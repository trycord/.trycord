import type { ReactNode } from 'react';
import type { ProfileDecoration } from '../../platform/pagesApi';
import './profile-ambience.css';

export function ProfileAmbience({ decoration }: { decoration?: ProfileDecoration }) {
  return decoration === 'ember' || decoration === 'dusk'
    ? <span className="tc-profile-ambience" data-decoration={decoration} aria-hidden="true" />
    : null;
}

export function ProfileBanner({ className, decoration, children }: {
  className: string; decoration?: ProfileDecoration; children?: ReactNode;
}) {
  return <div className={className} aria-hidden="true">
    {children}
    <ProfileAmbience decoration={decoration} />
  </div>;
}
