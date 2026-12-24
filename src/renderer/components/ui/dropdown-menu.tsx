import * as React from 'react'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent as HagiDropdownMenuContent,
  DropdownMenuItem as HagiDropdownMenuItem,
  DropdownMenuCheckboxItem as HagiDropdownMenuCheckboxItem,
  DropdownMenuRadioItem as HagiDropdownMenuRadioItem,
  DropdownMenuLabel as HagiDropdownMenuLabel,
  DropdownMenuSeparator as HagiDropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuGroup,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuRadioGroup,
} from '@hagicode/ui/dropdown-menu'

import { cn } from '@/lib/utils'

// The menu keeps the app's look: a bordered 6px-radius popover, 8px-radius-free rows with 8px side padding, and
// indicators on the left. @hagicode/ui places them on the right and uses a ring instead of a border.
const DropdownMenuContent = React.forwardRef<React.ElementRef<typeof HagiDropdownMenuContent>, React.ComponentProps<typeof HagiDropdownMenuContent>>(
  ({ className, ...props }, ref) => (
    <HagiDropdownMenuContent ref={ref} className={cn('min-w-[8rem] w-auto rounded-md border ring-0 shadow-md', className)} {...props} />
  ),
)
DropdownMenuContent.displayName = 'DropdownMenuContent'

const rowClasses = 'gap-2 rounded-sm px-2 py-1.5 text-sm'
const indicatorClasses = '[&>span:first-child]:left-2 [&>span:first-child]:right-auto'

const DropdownMenuItem = React.forwardRef<React.ElementRef<typeof HagiDropdownMenuItem>, React.ComponentProps<typeof HagiDropdownMenuItem>>(({ className, ...props }, ref) => (
  <HagiDropdownMenuItem ref={ref} className={cn(rowClasses, className)} {...props} />
))
DropdownMenuItem.displayName = 'DropdownMenuItem'

const DropdownMenuCheckboxItem = React.forwardRef<React.ElementRef<typeof HagiDropdownMenuCheckboxItem>, React.ComponentProps<typeof HagiDropdownMenuCheckboxItem>>(
  ({ className, ...props }, ref) => <HagiDropdownMenuCheckboxItem ref={ref} className={cn('rounded-sm py-1.5 pl-8 pr-2 text-sm', indicatorClasses, className)} {...props} />,
)
DropdownMenuCheckboxItem.displayName = 'DropdownMenuCheckboxItem'

const DropdownMenuRadioItem = React.forwardRef<React.ElementRef<typeof HagiDropdownMenuRadioItem>, React.ComponentProps<typeof HagiDropdownMenuRadioItem>>(
  ({ className, ...props }, ref) => <HagiDropdownMenuRadioItem ref={ref} className={cn('rounded-sm py-1.5 pl-8 pr-2 text-sm', indicatorClasses, className)} {...props} />,
)
DropdownMenuRadioItem.displayName = 'DropdownMenuRadioItem'

const DropdownMenuLabel = React.forwardRef<React.ElementRef<typeof HagiDropdownMenuLabel>, React.ComponentProps<typeof HagiDropdownMenuLabel>>(({ className, ...props }, ref) => (
  <HagiDropdownMenuLabel ref={ref} className={cn('px-2 py-1.5 text-sm font-semibold text-popover-foreground', className)} {...props} />
))
DropdownMenuLabel.displayName = 'DropdownMenuLabel'

const DropdownMenuSeparator = React.forwardRef<React.ElementRef<typeof HagiDropdownMenuSeparator>, React.ComponentProps<typeof HagiDropdownMenuSeparator>>(
  ({ className, ...props }, ref) => <HagiDropdownMenuSeparator ref={ref} className={cn('bg-muted', className)} {...props} />,
)
DropdownMenuSeparator.displayName = 'DropdownMenuSeparator'

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuGroup,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuRadioGroup,
}
