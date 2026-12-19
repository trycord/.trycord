import type { FederatedPlace } from '../../platform/developerApi';
import { refreshFederatedPlaces, useFederatedPlaces } from '../../platform/federatedPlaces';
import { federatedChannel, federatedLocation, federatedRoute, sameFederatedPlace } from '../../platform/federatedRoutes';
import { Icon } from '../../ui/Icon';
import { Link } from '../../ui/Link';
import './federated-workspace.css';

export function FederatedRail({ pathname, onPreview }: { pathname: string; onPreview?: (path: string) => void }) {
  const { rows, status } = useFederatedPlaces();
  const here = federatedLocation(pathname);
  const joined = rows.filter(place => place.relationship === 'joined');
  if (!joined.length && status !== 'failed') return null;
  return <div className="tc-rail-section tc-fed-rail-group" role="group" aria-label="Federated servers">
    <span className="tc-fed-rail-divider" aria-hidden="true" title="Federated servers"><Icon name="globe" size={13} /></span>
    {joined.map(place => {
      const current = sameFederatedPlace(place, here?.instance, here?.community);
      const label = place.name + ' · ' + (place.originName || 'Remote instance');
      const mark = <span className="tb-community-mark" aria-hidden="true">{Array.from(place.name.trim())[0]?.toUpperCase() || '?'}</span>;
      const className = 'tb-rail-link tb-rail-community tc-fed-rail-link' + (current ? ' is-current' : '');
      const to = federatedRoute(place);
      return onPreview ? <button className={className} key={to} type="button" aria-label={label} title={label} aria-pressed={current}
        onClick={() => onPreview(to)}>{mark}</button> :
        <Link className={className} key={to} to={to} aria-label={label} title={label} aria-current={current ? 'location' : undefined}>{mark}</Link>;
    })}
    {status === 'failed' ? <button type="button" className="tb-rail-link tb-rail-link--retry" aria-label="Retry federated servers"
      title="Retry federated servers" onClick={() => void refreshFederatedPlaces(true)}><Icon name="refresh" size={17} /></button> : null}
  </div>;
}

export function useOpenFederatedPlace(pathname: string): FederatedPlace | undefined {
  const where = federatedLocation(pathname);
  const { rows } = useFederatedPlaces();
  return rows.find(place => place.relationship === 'joined' && sameFederatedPlace(place, where?.instance, where?.community));
}

export function FederatedColumn({ pathname }: { pathname: string }) {
  const place = useOpenFederatedPlace(pathname);
  const where = federatedLocation(pathname);
  const active = place && federatedChannel(place, where?.channel);
  return <div className="tb-column-content tc-fed-column">
    {place ? <>
      <div className="tc-fed-identity">
        <span className="tb-community-mark" aria-hidden="true">{Array.from(place.name.trim())[0]?.toUpperCase() || '?'}</span>
        <div><strong>{place.name}</strong><span className="tc-fed-instance"><Icon name="globe" size={13} />{place.originName || 'Remote instance'}</span></div>
      </div>
      <nav className="tc-fed-channels" aria-label="Federated channels">
        <p>Relayed channels</p>
        {(place.channels || []).map(channel => <Link key={channel.id} className={'tb-column-link' + (channel.id === active?.id ? ' is-current' : '')}
          to={federatedRoute(place, channel.id)} aria-current={channel.id === active?.id ? 'page' : undefined}>
          <Icon name="hash" size={16} /><span>{channel.name}</span>
          {channel.canPost !== true ? <small className="tc-fed-channel-lock" aria-label="Read only" title="Read only"><Icon name="lock" size={14} /></small> : null}
        </Link>)}
        {!place.channels?.length ? <span className="tb-muted">No channels are shared here.</span> : null}
      </nav>
    </> : null}
    <Link className="tb-column-link tc-fed-directory-link" to="/federation"><Icon name="compass" size={16} />Federation directory</Link>
  </div>;
}
