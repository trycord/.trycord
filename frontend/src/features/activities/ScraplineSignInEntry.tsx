import { Link } from '../../ui/Link';
import { scraplineSignInHref } from './scraplineAuthEntry';
import './scrapline-sign-in.css';

export default function ScraplineSignInEntry({sessionIssue}:{sessionIssue?:string}){
  return <section className="sc-auth-entry" aria-labelledby="scrapline-auth-title">
    <div className="sc-auth-entry-panel">
      <p className="sc-auth-kicker">TRYCORD ACTIVITIES <span>DESKTOP PREVIEW</span></p>
      <h1 id="scrapline-auth-title">SCRAPLINE</h1>
      <p className="sc-auth-motto">Build it from scrap. Put it on the line.</p>
      <p>Sign in to this Trycord instance to open the Scrapline launch bay.</p>
      {sessionIssue&&<p role="status">{sessionIssue}</p>}
      <nav aria-label="Scrapline sign-in">
        <Link className="sc-auth-primary" to={scraplineSignInHref}>Sign in with Trycord</Link>
        <Link className="sc-auth-secondary" to="/home/activities">Back to game library</Link>
      </nav>
      <p className="sc-auth-note">Uses your existing Trycord sign-in. No separate Scrapline account.</p>
    </div>
    <div className="sc-auth-deck" aria-hidden="true">
      <span className="sc-auth-bay">BAY 07 <i>STANDBY</i></span>
      <span className="sc-auth-cross sc-auth-cross--first">+</span>
      <span className="sc-auth-cross sc-auth-cross--second">+</span>
      <span className="sc-auth-deck-trim"/>
    </div>
  </section>;
}
