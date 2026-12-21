import { useTranslation } from '../../platform/useTranslation';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { CommunityEmojiPicker, useCommunityEmojis } from '../community/CommunityEmoji';
import { EmberNotice, type EmberNoticeData } from '../../ui/EmberNotice';
import { Button, Spinner } from '../../ui/primitives';
import { Icon } from '../../ui/Icon';
import { insertMention, mentionAt, useMentionChoices, type MentionChoice } from './mentionCompletion';
import './mention-completion.css';
import './composer-mobile.css';
import { slashInsertion, slashPrefix, useSlashChoices } from './slashCompletion';
import type { ChannelSlashCommand } from '../../platform/api';
import './slash-completion.css';
import { hasPreviewLink, PreviewOption } from './Embeds';

// The adapter already removes plaintext for encrypted messages. Enrich only
// the prepared body, never the draft, and only with this existing send flag.
export function previewPreference(body: unknown, skip: boolean): unknown {
  if (!skip || !body || typeof body !== 'object' || 'envelopes' in body) return body;
  return { ...body, suppressEmbeds: true };
}

export function MessageComposer({
  label, value, maxLength, onChange, onSend, onFile, busy, editing, onCancel, skipPreview, onSkipPreview, channelBackfill, before, focusRequest, onEditLatest, notice, onDismissNotice, mentionServerId, mentionViewerId, slashChannelId,
}: {
  label: string;
  value: string;
  maxLength?: number;
  onChange: (value: string) => void;
  onSend: () => void;
  onFile?: (file: File) => void;
  busy?: boolean;
  editing?: boolean;
  onCancel?: () => void;
  skipPreview?: boolean;
  onSkipPreview?: (skip: boolean) => void;
  channelBackfill?: boolean;
  before?: ReactNode;
  focusRequest?: number;
  onEditLatest?: () => void;
  notice?: EmberNoticeData | null;
  onDismissNotice?: () => void;
  mentionServerId?: string;
  mentionViewerId?: string;
  slashChannelId?: string;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLTextAreaElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const emojis = useCommunityEmojis();
  const [picker, setPicker] = useState(false);
  const caret = useRef<[number, number] | null>(null);
  const listId = useId();
  const [selection, setSelection] = useState<[number, number] | null>(null);
  const [active, setActive] = useState(0);
  const mention = selection && !busy && !picker && mentionServerId
    ? mentionAt(value, selection[0], selection[1]) : null;
  const choices = useMentionChoices(mentionServerId, mention?.text, mentionViewerId);
  const [dismissedSlash, setDismissedSlash] = useState<string | null>(null);
  const slash = !busy && !editing && !picker && dismissedSlash !== value
    ? slashPrefix(value, selection) : null;
  const commands = useSlashChoices(slashChannelId, mentionViewerId, slash);
  const menuLength = commands.length || choices.length;
  const activeOption = Math.min(active, Math.max(0, menuLength - 1));
  function chooseSlash(command: ChannelSlashCommand) {
    if (slash === null) return;
    const next = slashInsertion(command);
    setSelection(null);
    onChange(next);
    requestAnimationFrame(() => { input.current?.focus(); input.current?.setSelectionRange(next.length, next.length); });
  }
  function syncSelection(target: HTMLTextAreaElement) {
    setSelection([target.selectionStart, target.selectionEnd]);
    setActive(0);
  }
  function chooseMention(choice: MentionChoice) {
    if (!mention) return;
    const replaced = insertMention(value, mention, choice.username);
    setSelection(null);
    onChange(replaced.value);
    requestAnimationFrame(() => { input.current?.focus(); input.current?.setSelectionRange(replaced.caret, replaced.caret); });
  }

  // Older webviews need a measured height; modern engines size the field in CSS.
  const measureInput = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const field = input.current;
    if (!field || globalThis.CSS?.supports('field-sizing', 'content')) return;
    let width = field.offsetWidth;
    const probe = document.createElement('textarea');
    probe.hidden = true;
    probe.tabIndex = -1;
    probe.setAttribute('aria-hidden', 'true');
    Object.assign(probe.style, {
      position: 'fixed', inset: '0 auto auto 0', visibility: 'hidden', pointerEvents: 'none',
      boxSizing: 'border-box', height: '0', minHeight: '0', overflow: 'hidden',
    });
    const measure = () => {
      const style = getComputedStyle(field);
      Object.assign(probe.style, {
        display: 'block', width: style.width, padding: style.padding, border: style.border,
        font: style.font, letterSpacing: style.letterSpacing, lineHeight: style.lineHeight,
        wordBreak: style.wordBreak, overflowWrap: style.overflowWrap, tabSize: style.tabSize,
      });
      probe.value = field.value;
      // Measuring the live input would briefly resize and clamp the chat scroll.
      field.parentElement?.append(probe);
      const borders = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
      field.style.height = `${probe.scrollHeight + borders}px`;
      probe.remove();
      probe.value = '';
    };
    measureInput.current = measure;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (width === field.offsetWidth) return;
      width = field.offsetWidth;
      measure();
    });
    observer?.observe(field);
    return () => { observer?.disconnect(); measureInput.current = null; field.style.removeProperty('height'); };
  }, []);
  useLayoutEffect(() => { measureInput.current?.(); }, [value]);

  useEffect(() => { if (editing || focusRequest) input.current?.focus(); }, [editing, focusRequest]);
  const reply = label === 'Reply in thread';
  const placeholder = editing ? t('composer.edit', 'Edit message') :
    reply ? t('composer.reply', 'Reply in thread') :
    label.startsWith('Message ') ? t('composer.recipient', 'Message {name}').replace('{name}', () => label.slice(8)) :
    label.startsWith('Start a topic in ') ? t('composer.topic', 'Start a topic in {name}').replace('{name}', () => label.slice(17)) : label;
  const submitLabel = editing ? (busy ? t('action.saving', 'Saving…') : t('action.save', 'Save'))
    : busy ? t('action.sending', 'Sending…') : reply ? t('action.reply', 'Reply') : t('action.send', 'Send');
  return (
    <form className="tb-message-composer tb-message-composer--compact" onSubmit={(event) => {
      event.preventDefault();
      if (!busy && value.trim()) onSend();
    }}>
      {before}
      {notice ? <EmberNotice title={notice.title} tone={notice.tone}
        onDismiss={onDismissNotice ? () => { onDismissNotice(); input.current?.focus(); } : undefined}>
        {notice.detail}
      </EmberNotice> : null}
      {editing ? <div className="tb-editing">
        <span><Icon name="edit" size={14} /> {t('composer.editing', 'Editing message')}</span>
        <Button tone="quiet" onClick={onCancel} disabled={busy}>{t('action.cancel', 'Cancel')}</Button>
      </div> : null}
      {!editing && onSkipPreview && hasPreviewLink(value)
        ? <div className="tb-composer-previews">
          <PreviewOption checked={!!skipPreview} disabled={busy} onChange={onSkipPreview} />
          {skipPreview && channelBackfill ? <span className="tb-muted">The community server may generate one later.</span> : null}
        </div> : null}
      {commands.length > 0 ? <ul role="listbox" aria-label="Slash commands" id={listId} className="tb-composer-mentions tb-composer-slash">
        {commands.map((command, index) => <li key={command.name} role="option" aria-selected={index === activeOption}
          id={listId + '-' + index} onMouseDown={event => event.preventDefault()} onClick={() => chooseSlash(command)}>
          <strong>/{command.name}</strong><small className="tb-slash-app">{command.appName}</small>
          {command.description ? <small className="tb-slash-description">{command.description}</small> : null}
          {command.options.length ? <small className="tb-slash-options">
            {command.options.map(option => option.name + '=' + (option.choices?.join('|') || option.type)
              + (option.required ? ' (required)' : '')).join(' · ')}
          </small> : null}
        </li>)}
      </ul> : choices.length > 0 ? <ul role="listbox" aria-label="People to mention" id={listId} className="tb-composer-mentions">
        {choices.map((choice, index) => <li key={choice.id} role="option" aria-selected={index === activeOption}
          id={listId + '-' + index} onMouseDown={event => event.preventDefault()} onClick={() => chooseMention(choice)}>
          <span>{choice.display}</span><small>@{choice.username}</small>
        </li>)}
      </ul> : null}
      <div className="tb-composer">
        {onFile && !editing ? <>
          <input ref={files} type="file" hidden onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onFile(file);
            event.target.value = '';
          }} />
          <Button tone="quiet" className="tb-composer-attach" onClick={() => files.current?.click()} disabled={busy}
            aria-label={t('composer.attach', 'Attach a file')} title={t('composer.attach', 'Attach a file')}><Icon name="plus" size={16} /></Button>
        </> : null}
        <textarea ref={input} className="tb-composer-input" rows={reply ? 2 : 1} enterKeyHint="enter"
          maxLength={maxLength} value={value} onChange={(event) => { setDismissedSlash(null); syncSelection(event.currentTarget); onChange(event.target.value); }}
          onSelect={event => syncSelection(event.currentTarget)} onBlur={() => { setSelection(null); setDismissedSlash(null); }}
          aria-controls={menuLength ? listId : undefined}
          aria-autocomplete={menuLength ? 'list' : undefined}
          aria-activedescendant={menuLength ? listId + '-' + activeOption : undefined}
          onKeyDown={(event) => {
            if (menuLength && !event.nativeEvent.isComposing && event.keyCode !== 229
                && !event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const direction = event.key === 'ArrowDown' ? 1 : -1;
                setActive((activeOption + direction + menuLength) % menuLength);
                document.getElementById(listId + '-' + ((activeOption + direction + menuLength) % menuLength))
                  ?.scrollIntoView?.({ block: 'nearest' });
                return;
              }
              if (event.key === 'Enter' || event.key === 'Tab') {
                event.preventDefault();
                const command = commands[activeOption];
                const choice = choices[activeOption];
                if (command) chooseSlash(command);
                else if (choice) chooseMention(choice);
                return;
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                if (commands.length) setDismissedSlash(value);
                setSelection(null);
                return;
              }
            }
            if (event.key === 'Escape' && editing && !busy) { event.preventDefault(); onCancel?.(); }
            if (event.key === 'ArrowUp' && !value && !editing && !busy && onEditLatest &&
              !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              onEditLatest();
            }
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
              // Touch keyboards use Enter for a newline. Send remains explicit.
              if (window.matchMedia?.('(pointer: coarse)').matches) return;
              event.preventDefault();
              if (!busy && value.trim()) onSend();
            }
          }}
          placeholder={placeholder} aria-label={placeholder} />
        {emojis.length ? <Button tone="quiet" className="tb-composer-attach"
          aria-label="Community emojis" title="Community emojis" aria-haspopup="dialog" disabled={busy}
          onClick={() => {
            caret.current = input.current ? [input.current.selectionStart, input.current.selectionEnd] : null;
            setPicker(true);
          }}><Icon name="smile" size={16} /></Button> : null}
        <Button type="submit" className="tb-composer-submit" disabled={!value.trim() || busy}
          aria-label={submitLabel} aria-busy={busy || undefined} title={submitLabel}>
          <span className="tb-composer-submit-label">{submitLabel}</span>
          <span className="tb-composer-submit-symbol" aria-hidden="true">
            {busy ? <Spinner label={submitLabel} /> : <Icon name={editing ? 'check' : reply ? 'reply' : 'arrow-up'} size={20} />}
          </span>
        </Button>
      </div>
      {picker ? <CommunityEmojiPicker onClose={() => setPicker(false)} onPick={token => {
        const [start, end] = caret.current || [value.length, value.length];
        const left = value.slice(0, start);
        const right = value.slice(end);
        const addition = (left && !/\s$/.test(left) ? ' ' : '') + token + ' ';
        onChange(left + addition + right);
        setPicker(false);
        requestAnimationFrame(() => { input.current?.focus(); input.current?.setSelectionRange(start + addition.length, start + addition.length); });
      }} /> : null}
    </form>
  );
}
