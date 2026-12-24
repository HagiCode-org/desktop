import * as React from 'react'
import { Checkbox as HagiCheckbox } from '@hagicode/ui/checkbox'

import { cn } from '@/lib/utils'

// Thin look layer over @hagicode/ui's Checkbox: a 16px square in the primary colour, as before.
const Checkbox = React.forwardRef<React.ElementRef<typeof HagiCheckbox>, React.ComponentProps<typeof HagiCheckbox>>(({ className, ...props }, ref) => (
  <HagiCheckbox
    ref={ref}
    className={cn(
      'peer h-4 w-4 rounded-sm border border-primary bg-background ring-offset-background focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground dark:bg-background aria-checked:border-primary dark:aria-checked:border-primary',
      className,
    )}
    {...props}
  />
))
Checkbox.displayName = 'Checkbox'

export { Checkbox }
