'use client'

import * as React from 'react'
import { ScrollArea as HagiScrollArea, ScrollBar as HagiScrollBar } from '@hagicode/ui/scroll-area'

import { cn } from '@/lib/utils'

// @hagicode/ui does not take viewport, scrollbar or thumb class props. Style those parts from the root className with
// `[&_[data-slot=...]]` selectors (see SidebarNavigation.tsx), and keep the root's rounded corners clipped as before.
const ScrollArea = React.forwardRef<React.ElementRef<typeof HagiScrollArea>, React.ComponentProps<typeof HagiScrollArea>>(({ className, ...props }, ref) => (
  <HagiScrollArea ref={ref} className={cn('overflow-hidden', className)} {...props} />
))
ScrollArea.displayName = 'ScrollArea'

const ScrollBar = HagiScrollBar

export { ScrollArea, ScrollBar }
