import type { ReactNode } from 'react';

// Welcome heading shown straight on the page's background picture.
export default function WelcomeBanner({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className='flex min-h-[110px] flex-col justify-end pb-5 pt-6 text-white sm:min-h-[150px]'>
      <h1 className='text-2xl font-bold drop-shadow sm:text-3xl'>{title}</h1>
      {subtitle && <p className='mt-1 text-sm text-slate-100 drop-shadow'>{subtitle}</p>}
      {children}
    </div>
  );
}
