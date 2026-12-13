mod updater;

use std::{fs, io::ErrorKind, path::PathBuf};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;
use trycord_instance::{instance_origin, OFFICIAL_INSTANCE};

fn selection_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|dir| dir.join("instance-origin"))
        .map_err(|_| "The app could not open its configuration directory.".into())
}

#[tauri::command]
fn native_official_instance() -> &'static str {
    OFFICIAL_INSTANCE
}

#[tauri::command]
fn native_selected_instance(app: tauri::AppHandle) -> Result<Option<String>, String> {
    match fs::read_to_string(selection_path(&app)?) {
        Ok(value) => Ok(instance_origin(&value).ok()),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(_) => Err("The app could not read the selected instance.".into()),
    }
}

#[tauri::command]
fn native_validate_instance(address: String) -> Result<String, String> {
    instance_origin(&address).map_err(str::to_owned)
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct InstanceIdentity {
    name: String,
    instance_id: String,
    api_version: Option<u32>,
}

#[tauri::command]
async fn native_probe_instance(address: String) -> Result<InstanceIdentity, String> {
    let origin = native_validate_instance(address)?;
    let http = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(8))
        .build()
        .map_err(|_| "The app could not start a connection.")?;
    let mut reply = http
        .get(format!("{origin}/api/instance"))
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|_| "The instance did not answer over a trusted connection.")?;
    if !reply.status().is_success() {
        return Err("That server did not return a Trycord instance description.".into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = reply
        .chunk()
        .await
        .map_err(|_| "The instance reply was incomplete.")?
    {
        if chunk.len() > (64 * 1024usize).saturating_sub(bytes.len()) {
            return Err("The instance reply was too large.".into());
        }
        bytes.extend(chunk);
    }
    let result: InstanceIdentity = serde_json::from_slice(&bytes)
        .map_err(|_| "That address does not look like a Trycord instance.")?;
    if result.name.trim().is_empty()
        || result.name.chars().count() > 150
        || result.instance_id.trim().is_empty()
        || result.instance_id.len() > 160
    {
        return Err("The instance did not provide a valid identity.".into());
    }
    Ok(result)
}

#[tauri::command]
fn native_save_instance(app: tauri::AppHandle, address: String) -> Result<String, String> {
    let origin = native_validate_instance(address)?;
    let path = selection_path(&app)?;
    let parent = path.parent().ok_or("The instance location is invalid.")?;
    fs::create_dir_all(parent)
        .map_err(|_| "The app could not create its configuration directory.")?;
    fs::write(path, &origin).map_err(|_| "The app could not remember this instance.")?;
    Ok(origin)
}

#[tauri::command]
fn native_open_link(app: tauri::AppHandle, href: String) -> Result<(), String> {
    let url = url::Url::parse(&href).map_err(|_| "The link is invalid.")?;
    if !matches!(url.scheme(), "https" | "http")
        || url.host().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err("That link cannot be opened in an external browser.".into());
    }
    app.opener()
        .open_url(url.as_str(), None::<&str>)
        .map_err(|_| "The system browser could not open this link.".into())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_opener::init());
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    builder
        .setup(|app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Trycord")
                .inner_size(1180.0, 800.0)
                .on_navigation(|url| {
                    let host = url.host_str().unwrap_or("");
                    // Only the packaged UI gets access to the shell commands.
                    (url.scheme() == "tauri" && host == "localhost")
                        || (matches!(url.scheme(), "http" | "https") && host == "tauri.localhost")
                })
                .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
                .build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            native_official_instance,
            native_selected_instance,
            native_validate_instance,
            native_probe_instance,
            native_save_instance,
            native_open_link,
            updater::native_update_check,
            updater::native_update_install
        ])
        .run(tauri::generate_context!())
        .expect("could not start Trycord");
}
