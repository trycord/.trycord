import { useState } from 'react';
import { Api, request, type ChannelRow } from '../platform/api';
import { Button, Card, Notice } from '../ui/primitives';
import { Dialog } from '../ui/overlays';
import { CommunityLinks } from './CommunityPages';
import { LoadState, Page, PageLink, readable, useRead } from './PageDirectory';

type Option = { id?: string; label: string; roleIds: string[]; channelIds: string[] };
type Question = { id?: string; text: string; kind: 'single' | 'multiple'; required: boolean; options: Option[] };
interface Welcome {
  enabled: boolean;
  welcomeTitle: string | null;
  welcomeBody: string | null;
  rules: { id?: string; text: string }[];
  defaultChannels: string[];
  required: boolean;
}
type Configuration = Welcome & { questions: Question[] };
type Preview = Welcome & { questions: (Omit<Question, 'id' | 'options'> & {
  id: string; options: { id: string; label: string; grantsRoles: number; revealsChannels: number }[];
})[] };
const path = (server: string) => '/api/servers/' + encodeURIComponent(server) + '/onboarding';
const channelUrl = (server: string, channel: string) => '/server/' + encodeURIComponent(server) + '/channel/' + encodeURIComponent(channel);
const emptyOption = (): Option => ({ label: '', roleIds: [], channelIds: [] });

export function CommunityOnboarding({ serverId, manage }: { serverId: string; manage: boolean }) {
  return manage ? <EditorRoute serverId={serverId} /> : <MemberRoute serverId={serverId} />;
}
function EditorRoute({ serverId }: { serverId: string }) {
  const state = useRead(async signal => {
    const [data, channels] = await Promise.all([
      request<{ onboarding: Configuration; eligibleRoles: { id: string; name: string }[] }>('GET', path(serverId), { signal }),
      Api.channels(serverId),
    ]);
    return { ...data, channels: channels.channels };
  }, [serverId]);
  return <Page group="Community settings" title="Onboarding settings" summary="Write a welcome and choose what answers reveal.">
    <CommunityLinks serverId={serverId} showManage={!!state.data} selected="/settings" />
    <LoadState {...state} />
    {state.data ? <OnboardingEditor serverId={serverId} initial={state.data.onboarding}
      roles={state.data.eligibleRoles} channels={state.data.channels || []} /> : null}
  </Page>;
}
function CheckList({ label, items, current, onChange }: { label: string; items: { id: string; name: string }[];
  current: string[]; onChange: (output: string[]) => void }) {
  return <fieldset className="tb-stack"><legend>{label}</legend>
    {items.length ? items.map(item => <label key={item.id}>
      <input type="checkbox" checked={current.includes(item.id)} onChange={event => {
        onChange(event.currentTarget.checked ? [...current, item.id] : current.filter(id => id !== item.id));
      }} /> {item.name}
    </label>) : <p className="tb-muted">No eligible choices.</p>}
  </fieldset>;
}
function OnboardingEditor({ serverId, initial, roles, channels }: { serverId: string; initial: Configuration;
  roles: { id: string; name: string }[]; channels: ChannelRow[] }) {
  const [draft, setDraft] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  function editQuestion(index: number, patch: Partial<Question>) {
    setDraft(value => ({ ...value, questions: value.questions.map((question, i) => i === index ? { ...question, ...patch } : question) }));
  }
  async function save() {
    setBusy(true); setError(''); setSaved(false);
    try {
      const answer = await request<{ onboarding: Configuration }>('PUT', path(serverId), { body: {
        ...draft, rules: draft.rules.filter(rule => rule.text.trim()), welcomeTitle: draft.welcomeTitle?.trim() || null,
      } });
      setDraft(answer.onboarding); setConfirm(false); setSaved(true);
    } catch (failure) { setError(readable(failure)); }
    finally { setBusy(false); }
  }
  return <Card title="Welcome and questions">
    <form className="tb-stack" onSubmit={event => { event.preventDefault(); setError(''); setSaved(false); setConfirm(true); }}>
      <label><input type="checkbox" role="switch" className="ui-switch-input" checked={draft.enabled} onChange={event => setDraft({ ...draft, enabled: event.currentTarget.checked })} /> Show onboarding</label>
      <label><input type="checkbox" role="switch" className="ui-switch-input" checked={draft.required} onChange={event => setDraft({ ...draft, required: event.currentTarget.checked })} /> Mark onboarding as required</label>
      <label className="ui-field">Welcome title<input className="ui-input" maxLength={200} value={draft.welcomeTitle || ''}
        onChange={event => setDraft({ ...draft, welcomeTitle: event.currentTarget.value })} /></label>
      <label className="ui-field">Welcome message<textarea className="ui-input" rows={3} maxLength={4000} value={draft.welcomeBody || ''}
        onChange={event => setDraft({ ...draft, welcomeBody: event.currentTarget.value })} /></label>
      <label className="ui-field">Rules, one per line<textarea className="ui-input" rows={4} value={draft.rules.map(rule => rule.text).join('\n')}
        onChange={event => setDraft({ ...draft, rules: event.currentTarget.value.split('\n').map((text, i) => ({ id: draft.rules[i]?.id, text })) })} /></label>
      <CheckList label="Default channels" items={channels} current={draft.defaultChannels} onChange={defaultChannels => setDraft({ ...draft, defaultChannels })} />
      {draft.questions.map((question, i) => <fieldset className="tb-stack tb-onboarding-question" key={question.id || i}>
        <legend>Question {i + 1}</legend>
        <label className="ui-field">Question text<input className="ui-input" required maxLength={500}
          value={question.text} onChange={event => editQuestion(i, { text: event.currentTarget.value })} /></label>
        <label><input type="checkbox" role="switch" className="ui-switch-input" checked={question.required} onChange={event => editQuestion(i, { required: event.currentTarget.checked })} /> Require an answer</label>
        <label><input type="checkbox" role="switch" className="ui-switch-input" checked={question.kind === 'multiple'}
          onChange={event => editQuestion(i, { kind: event.currentTarget.checked ? 'multiple' : 'single' })} /> Allow multiple choices</label>
        {question.options.map((option, j) => {
          const change = (patch: Partial<Option>) => editQuestion(i, {
            options: question.options.map((row, at) => at === j ? { ...row, ...patch } : row),
          });
          return <details key={option.id || j} open>
            <summary>{option.label || 'New option'}</summary>
            <div className="tb-stack">
              <label className="ui-field">Option label<input className="ui-input" required maxLength={200} value={option.label}
                onChange={event => change({ label: event.currentTarget.value })} /></label>
              <CheckList label="Roles this option grants" items={roles} current={option.roleIds} onChange={roleIds => change({ roleIds })} />
              <CheckList label="Channels this option shows" items={channels} current={option.channelIds} onChange={channelIds => change({ channelIds })} />
              <Button tone="quiet" disabled={question.options.length < 2}
                onClick={() => editQuestion(i, { options: question.options.filter((_, n) => n !== j) })}>Remove option</Button>
            </div>
          </details>;
        })}
        <div className="tb-form-actions">
          <Button tone="quiet" disabled={question.options.length >= 15}
            onClick={() => editQuestion(i, { options: [...question.options, emptyOption()] })}>Add option</Button>
          <Button tone="danger" onClick={() => setDraft({ ...draft, questions: draft.questions.filter((_, n) => n !== i) })}>Remove question</Button>
        </div>
      </fieldset>)}
      <div className="tb-form-actions">
        <Button tone="quiet" disabled={draft.questions.length >= 20} onClick={() => setDraft({ ...draft, questions: [...draft.questions,
          { text: '', kind: 'single', required: false, options: [emptyOption()] }] })}>Add question</Button>
        <Button type="submit" disabled={busy}>Save onboarding</Button>
      </div>
      {saved ? <p role="status">Onboarding saved.</p> : null}
    </form>
    {confirm ? <Dialog open title="Save onboarding changes?" description="The server replaces the saved questions. Members may need to answer them again."
      onClose={() => { if (!busy) setConfirm(false); }} actions={<>
        <Button tone="quiet" disabled={busy} onClick={() => setConfirm(false)}>Cancel</Button>
        <Button disabled={busy} onClick={() => {
          if (busy) return;
          void save();
        }}>Confirm save</Button></>}>
      {error ? <Notice tone="bad">{error}</Notice> : null}
    </Dialog> : null}
  </Card>;
}

function MemberRoute({ serverId }: { serverId: string }) {
  const state = useRead(async signal => {
    const preview = (await request<{ onboarding: Preview }>('GET', path(serverId) + '/preview', { signal })).onboarding;
    if (!preview.enabled) return { preview, answers: {}, channels: [] as ChannelRow[], ids: [] as string[] };
    const [mine, tree] = await Promise.all([request<{ answers: { questionId: string; optionIds: string[] }[]; channels: string[] }>(
      'GET', path(serverId) + '/me', { signal }), Api.channels(serverId)]);
    return { preview, answers: Object.fromEntries(mine.answers.map(row => [row.questionId, row.optionIds])),
      channels: tree.channels || [], ids: mine.channels };
  }, [serverId]);

  return <Page group="Community" title="Getting started" summary="Read the welcome, choose your answers, and find the channels you can open.">
    <CommunityLinks serverId={serverId} selected="/onboarding" />
    <LoadState {...state} />
    {state.data ? state.data.preview.enabled ? <MemberChoices key={serverId} serverId={serverId} initial={state.data} />
      : <Notice>This community has not enabled onboarding.</Notice> : null}
  </Page>;
}
function MemberChoices({ serverId, initial }: { serverId: string; initial: {
  preview: Preview; answers: Record<string, string[]>; ids: string[]; channels: ChannelRow[];
} }) {
  const { preview } = initial;
  const [choices, setChoices] = useState(initial.answers);
  const [shown, setShown] = useState(initial.channels.filter(channel => initial.ids.includes(channel.id)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const needAnswer = preview.questions.some(question => question.required && !(choices[question.id] || []).length);
  async function save() {
    setBusy(true); setError(''); setSaved(false);
    try {
      const answer = await request<{ channelsRevealed: string[] }>('POST', path(serverId) + '/answers', { body: {
        answers: preview.questions.map(question => ({ questionId: question.id, optionIds: choices[question.id] || [] })),
      } });
      const updated = await Api.channels(serverId);
      const ids = new Set([...preview.defaultChannels, ...answer.channelsRevealed]);
      setShown((updated.channels || []).filter(channel => ids.has(channel.id)));
      setSaved(true);
    } catch (failure) { setError(readable(failure)); }
    finally { setBusy(false); }
  }
  return <>
    <Card title={preview.welcomeTitle || 'Welcome'}>
      {preview.welcomeBody ? <p className="tp-description">{preview.welcomeBody}</p> : null}
      {preview.rules.length ? <ul>{preview.rules.map((rule, i) => <li key={rule.id || i}>{rule.text}</li>)}</ul> : null}
    </Card>
    {preview.questions.length ? <Card title="Your answers">
      <form className="tb-stack" onSubmit={event => { event.preventDefault(); if (!needAnswer && !busy) void save(); }}>
        {preview.questions.map(question => <fieldset className="tb-onboarding-question tb-stack" key={question.id}>
          <legend>{question.text}{question.required ? ' (required)' : ''}</legend>
          {question.options.map(option => <label key={option.id}><input
            type={question.kind === 'single' ? 'radio' : 'checkbox'} name={question.id}
            checked={(choices[question.id] || []).includes(option.id)} onChange={event => {
              const selected = choices[question.id] || [];
              setChoices({ ...choices, [question.id]: question.kind === 'single'
                ? [option.id] : event.currentTarget.checked ? [...selected, option.id] : selected.filter(id => id !== option.id) });
            }} /> {option.label}
            {option.grantsRoles || option.revealsChannels ? <span className="tb-list-sub"> ({option.grantsRoles} roles · {option.revealsChannels} channels)</span> : null}
          </label>)}
          {question.kind === 'single' && !question.required ? <Button tone="quiet"
            onClick={() => setChoices({ ...choices, [question.id]: [] })}>Clear answer</Button> : null}
        </fieldset>)}
        {error ? <Notice tone="bad">{error}</Notice> : null}
        {saved ? <p role="status">Answers saved.</p> : null}
        <Button type="submit" disabled={busy || needAnswer}>Save answers</Button>
      </form>
    </Card> : null}
    {shown.length ? <Card title="Suggested channels"><div className="tp-actions">
      {shown.map(channel => <PageLink key={channel.id} to={channelUrl(serverId, channel.id)}>{channel.name}</PageLink>)}
    </div></Card> : null}
  </>;
}
