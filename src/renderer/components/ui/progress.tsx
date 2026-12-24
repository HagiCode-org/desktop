'use client'

import * as React from 'react'
import { Progress as HagiProgress } from '@hagicode/ui/progress'

import { cn } from '@/lib/utils'

// Keeps the app's 16px secondary-track progress bar; @hagicode/ui defaults to a 4px muted track.
const Progress = React.forwardRef<React.ElementRef<typeof HagiProgress>, React.ComponentProps<typeof HagiProgress>>(({ className, ...props }, ref) => (
  <HagiProgress ref={ref} className={cn('h-4 bg-secondary', className)} {...props} />
))
Progress.displayName = 'Progress'

export { Progress }
