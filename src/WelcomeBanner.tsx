import type { ReactNode } from 'react';

// Picture banner at the top of the learner and parent pages.
export default function WelcomeBanner({
  title,
  subtitle,
  parent,
  children,
}: {
  title: string;
  subtitle?: string;
  parent?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={`${parent ? 'welcome-banner parent-banner' : 'welcome-banner'} flex min-h-[140px] flex-col justify-end rounded-2xl p-5 text-white shadow-sm sm:min-h-[170px]`}>
      <h1 className='text-xl font-bold drop-shadow sm:text-2xl'>{title}</h1>
      {subtitle && <p className='mt-1 text-sm text-slate-100 drop-shadow'>{subtitle}</p>}
      {children}
    </div>
  );
}
