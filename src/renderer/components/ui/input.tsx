import * as React from 'react'
import { Input as HagiInput } from '@hagicode/ui/input'

import { cn } from '@/lib/utils'

// Thin look layer over @hagicode/ui's Input: 40px field, 6px radius, solid background and the 2px focus ring, as before.
const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(({ className, type, ...props }, ref) => {
  return (
    <HagiInput
      type={type}
      ref={ref}
      className={cn(
        'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-background disabled:opacity-50 md:text-sm dark:bg-background dark:disabled:bg-background',
        className,
      )}
      {...props}
    />
  )
})
Input.displayName = 'Input'

export { Input }
