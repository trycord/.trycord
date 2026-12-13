use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateState {
    status: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    version: Option<String>,
    automatic: bool,
}

#[derive(Serialize)]
#[serde(tag = "stage", rename_all = "camelCase")]
pub enum UpdateProgress {
    Preparing,
    #[serde(rename_all = "camelCase")]
    Downloading {
        downloaded_bytes: u64,
        total_bytes: Option<u64>,
    },
    Verifying,
    Handoff,
}

#[cfg(desktop)]
fn automatic_updates() -> bool {
    cfg!(target_os = "windows") && option_env!("TRYCORD_AUTOMATIC_UPDATES") == Some("1")
}

#[cfg(desktop)]
async fn checked_update(
    app: &tauri::AppHandle,
) -> Result<Option<tauri_plugin_updater::Update>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let (endpoint, key) = update_feed()?;
    app.updater_builder()
        .pubkey(key)
        .endpoints(vec![endpoint])
        .map_err(|_| "The update feed is not configured correctly.")?
        .timeout(std::time::Duration::from_secs(8))
        .build()
        .map_err(|_| "The native updater could not start.")?
        .check()
        .await
        .map_err(|_| {
            "Could not check the signed release feed. You can try again or open Trycord.".to_owned()
        })
}

#[cfg(desktop)]
fn update_feed() -> Result<(url::Url, &'static str), String> {
    let endpoint = option_env!("TRYCORD_UPDATE_ENDPOINT")
        .filter(|value| !value.trim().is_empty())
        .ok_or("There is no release feed for this build.")?;
    let key = option_env!("TRYCORD_UPDATE_PUBLIC_KEY")
        .filter(|value| !value.trim().is_empty())
        .ok_or("There is no release verification key for this build.")?;
    let url = url::Url::parse(endpoint).map_err(|_| "The release feed address is invalid.")?;
    if url.scheme() != "https"
        || url.host().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("The release feed must use a trusted HTTPS address.".into());
    }
    Ok((url, key))
}

#[tauri::command]
pub async fn native_update_check(app: tauri::AppHandle) -> Result<UpdateState, String> {
    #[cfg(mobile)]
    {
        let _ = app;
        Ok(UpdateState {
            status: "store-managed",
            version: None,
            automatic: false,
        })
    }
    #[cfg(desktop)]
    {
        if option_env!("TRYCORD_UPDATE_ENDPOINT").is_none()
            || option_env!("TRYCORD_UPDATE_PUBLIC_KEY").is_none()
        {
            return Ok(UpdateState {
                status: "unconfigured",
                version: None,
                automatic: false,
            });
        }
        let update = checked_update(&app).await?;
        Ok(match update {
            Some(update) => UpdateState {
                status: "available",
                version: Some(update.version),
                automatic: automatic_updates(),
            },
            None => UpdateState {
                status: "current",
                version: None,
                automatic: false,
            },
        })
    }
}

#[tauri::command]
pub async fn native_update_install(
    app: tauri::AppHandle,
    expected_version: String,
    progress: tauri::ipc::Channel<UpdateProgress>,
) -> Result<(), String> {
    #[cfg(mobile)]
    {
        let _ = (app, expected_version, progress);
        Err("Updates for this device are installed by the app store.".into())
    }
    #[cfg(desktop)]
    {
        use std::sync::atomic::{AtomicBool, Ordering};
        static INSTALLING: AtomicBool = AtomicBool::new(false);
        struct InstallGuard;
        impl Drop for InstallGuard {
            fn drop(&mut self) {
                INSTALLING.store(false, Ordering::Release);
            }
        }
        if INSTALLING.swap(true, Ordering::AcqRel) {
            return Err("An update is already being applied.".into());
        }
        let _guard = InstallGuard;
        let _ = progress.send(UpdateProgress::Preparing);
        let mut update = checked_update(&app)
            .await?
            .ok_or("The update is no longer available.")?;
        if expected_version != update.version {
            return Err("The available release changed. Check for updates again first.".into());
        }
        // The metadata check has a short timeout; the full installer needs longer.
        use std::sync::Mutex;
        use std::time::{Duration, Instant};
        update.timeout = Some(Duration::from_secs(300));
        let received = Mutex::new((0u64, None));
        let mut last_sent: Option<Instant> = None;
        let send_bytes = || {
            let (downloaded_bytes, total_bytes) = *received.lock().expect("update progress lock");
            let _ = progress.send(UpdateProgress::Downloading {
                downloaded_bytes,
                total_bytes,
            });
        };
        let bytes = update
            .download(
                |chunk_length, total_bytes| {
                    {
                        let mut count = received.lock().expect("update progress lock");
                        let downloaded_bytes = count.0.saturating_add(chunk_length as u64);
                        *count = (
                            downloaded_bytes,
                            total_bytes.filter(|&total| total >= downloaded_bytes && total > 0),
                        );
                    }
                    let now = Instant::now();
                    if last_sent
                        .is_none_or(|last| now.duration_since(last) >= Duration::from_millis(150))
                    {
                        last_sent = Some(now);
                        send_bytes();
                    }
                },
                || {
                    // Flush the actual byte count at EOF before Tauri checks the signature.
                    send_bytes();
                    let _ = progress.send(UpdateProgress::Verifying);
                },
            )
            .await
            .map_err(|_| {
                "Could not download or verify the update. The installer was not started."
            })?;

        // Windows exits this process after spawning the installer; the installer owns
        // the next steps and relaunch. Other platforms restart after install returns.
        let _ = progress.send(UpdateProgress::Handoff);
        update
            .install(bytes)
            .map_err(|_| "The verified update installer could not be started.")?;
        app.restart();
    }
}
