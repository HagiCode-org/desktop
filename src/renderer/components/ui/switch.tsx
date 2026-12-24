import * as React from 'react'
import { Switch as HagiSwitch } from '@hagicode/ui/switch'

import { cn } from '@/lib/utils'

// Thin look layer over @hagicode/ui's Switch: a 44x24 track with a 20px thumb, as before. The thumb is rendered by the
// package, so its size and travel are set through its data-slot from the root.
const Switch = React.forwardRef<HTMLButtonElement, React.ComponentProps<typeof HagiSwitch>>(({ className, ...props }, ref) => (
  <HagiSwitch
    ref={ref}
    className={cn(
      'h-6 w-11 cursor-pointer border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[size=default]:h-6 data-[size=default]:w-11 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input *:data-[slot=switch-thumb]:size-5! *:data-[slot=switch-thumb]:bg-background *:data-[slot=switch-thumb]:shadow-lg *:data-[slot=switch-thumb]:ring-0 dark:*:data-[slot=switch-thumb]:bg-background *:data-[slot=switch-thumb]:data-checked:translate-x-5! *:data-[slot=switch-thumb]:data-unchecked:translate-x-0!',
      className,
    )}
    {...props}
  />
))
Switch.displayName = 'Switch'

export { Switch }
