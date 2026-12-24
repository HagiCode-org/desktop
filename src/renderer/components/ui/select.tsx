import * as React from 'react'
import {
  Select,
  SelectContent as HagiSelectContent,
  SelectGroup,
  SelectItem as HagiSelectItem,
  SelectLabel as HagiSelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator as HagiSelectSeparator,
  SelectTrigger as HagiSelectTrigger,
  SelectValue,
} from '@hagicode/ui/select'

import { cn } from '@/lib/utils'

// Trigger: 40px field with a 6px radius and the app's plain background (no dark translucency), as before.
const SelectTrigger = React.forwardRef<React.ElementRef<typeof HagiSelectTrigger>, React.ComponentProps<typeof HagiSelectTrigger>>(({ className, ...props }, ref) => (
  <HagiSelectTrigger
    ref={ref}
    className={cn(
      'h-10 w-full rounded-md border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:border-input focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 data-[size=default]:h-10 dark:bg-background dark:hover:bg-background [&>span]:line-clamp-1',
      className,
    )}
    {...props}
  />
))
SelectTrigger.displayName = 'SelectTrigger'

// The package defaults to item-aligned positioning, which covers the trigger; the app's menus open below it (popper).
const SelectContent = React.forwardRef<React.ElementRef<typeof HagiSelectContent>, React.ComponentProps<typeof HagiSelectContent>>(
  ({ className, position = 'popper', ...props }, ref) => (
    <HagiSelectContent ref={ref} position={position} className={cn('rounded-md border ring-0 *:data-[position=popper]:p-1', className)} {...props} />
  ),
)
SelectContent.displayName = 'SelectContent'

const SelectItem = React.forwardRef<React.ElementRef<typeof HagiSelectItem>, React.ComponentProps<typeof HagiSelectItem>>(({ className, ...props }, ref) => (
  <HagiSelectItem
    ref={ref}
    className={cn('rounded-sm py-1.5 pl-8 pr-2 [&>span:first-child]:left-2 [&>span:first-child]:right-auto', className)}
    {...props}
  />
))
SelectItem.displayName = 'SelectItem'

const SelectLabel = React.forwardRef<React.ElementRef<typeof HagiSelectLabel>, React.ComponentProps<typeof HagiSelectLabel>>(({ className, ...props }, ref) => (
  <HagiSelectLabel ref={ref} className={cn('py-1.5 pl-8 pr-2 text-sm font-semibold text-popover-foreground', className)} {...props} />
))
SelectLabel.displayName = 'SelectLabel'

const SelectSeparator = React.forwardRef<React.ElementRef<typeof HagiSelectSeparator>, React.ComponentProps<typeof HagiSelectSeparator>>(({ className, ...props }, ref) => (
  <HagiSelectSeparator ref={ref} className={cn('bg-muted', className)} {...props} />
))
SelectSeparator.displayName = 'SelectSeparator'

export { Select, SelectGroup, SelectValue, SelectTrigger, SelectContent, SelectLabel, SelectItem, SelectSeparator, SelectScrollUpButton, SelectScrollDownButton }
