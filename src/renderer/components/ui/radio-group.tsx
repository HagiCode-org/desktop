import * as React from 'react'
import { RadioGroup as HagiRadioGroup, RadioGroupItem as HagiRadioGroupItem } from '@hagicode/ui/radio-group'

import { cn } from '@/lib/utils'

// Thin look layer over @hagicode/ui's radio group: a 16px primary ring, transparent, with a 10px primary dot when
// checked (the package fills the circle instead), as before.
function RadioGroup({ className, ...props }: React.ComponentProps<typeof HagiRadioGroup>) {
  return <HagiRadioGroup className={cn('grid gap-2', className)} {...props} />
}

function RadioGroupItem({ className, ...props }: React.ComponentProps<typeof HagiRadioGroupItem>) {
  return (
    <HagiRadioGroupItem
      className={cn(
        'aspect-square size-4 border border-primary bg-transparent text-primary ring-offset-background focus:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-transparent data-checked:border-primary data-checked:bg-transparent data-checked:text-primary dark:data-checked:bg-transparent [&_[data-slot=radio-group-indicator]_span]:size-2.5 [&_[data-slot=radio-group-indicator]_span]:bg-primary',
        className,
      )}
      {...props}
    />
  )
}

export { RadioGroup, RadioGroupItem }
