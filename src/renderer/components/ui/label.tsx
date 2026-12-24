import * as React from 'react'
import { Label as HagiLabel } from '@hagicode/ui/label'

import { cn } from '@/lib/utils'

// Thin look layer over @hagicode/ui's Label: an inline text label with a tight line height, as before.
function Label({ className, ...props }: React.ComponentProps<typeof HagiLabel>) {
  return <HagiLabel className={cn('inline select-text text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70', className)} {...props} />
}

export { Label }
