import * as React from 'react';
import { Input as InputPrimitive } from '@base-ui/react/input';

import { cn } from '../../lib/utils';

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        'liquid-input flex min-h-[42px] w-full min-w-0 rounded-xl px-3.5 py-2 text-sm text-slate-50 placeholder:text-slate-400 outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-slate-50 focus-visible:border-emerald-500/55 focus-visible:ring-2 focus-visible:ring-emerald-500/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-red-500/60 aria-invalid:ring-2 aria-invalid:ring-red-500/20',
        className
      )}
      {...props}
    />
  );
}

export { Input };
