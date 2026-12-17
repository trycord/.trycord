import { PagesApi } from '../../platform/pagesApi';
import { Link } from '../../ui/Link';
import { LoadState, useRead } from '../../screens/PageDirectory';
import { ProfileStudio } from './PersonalSpace';
import './profile-studio-workspace.css';

export function ProfileStudioWorkspace() {
  const account = useRead(signal => PagesApi.me(signal), []);
  return <section className="ef-studio-page" aria-labelledby="ef-studio-title">
    <header className="ef-studio-heading">
      <div>
        <p className="tb-kicker">Personal space</p>
        <h1 className="tb-title" id="ef-studio-title">Profile Studio</h1>
        <p className="tb-lede">Arrange what you want to share. New widgets start private, and your profile’s privacy settings still apply.</p>
      </div>
      <Link to="/settings/profile" className="ui-button ui-button--quiet">Profile settings</Link>
    </header>
    <LoadState waiting={account.waiting && 'Loading your profile workspace…'} error={account.error} retry={account.retry} />
    {account.data?.personalSpace ? <ProfileStudio key={account.data.id} accountId={account.data.id} initial={account.data.personalSpace} /> :
      account.data ? <p className="tp-meta">Profile Studio is not enabled on this instance.</p> : null}
  </section>;
}
