import * as React from 'react'
import { Card as HagiCard, CardHeader as HagiCardHeader, CardTitle as HagiCardTitle, CardDescription as HagiCardDescription, CardContent as HagiCardContent, CardFooter as HagiCardFooter } from '@hagicode/ui/card'

import { cn } from '@/lib/utils'

// Thin look layer over @hagicode/ui's Card parts: bordered, square-ish panels with padding 24px and no inner gaps, as before.
function Card({ className, ...props }: React.ComponentProps<'div'>) {
  return <HagiCard className={cn('block gap-0 rounded-lg border bg-card py-0 text-base text-card-foreground shadow-sm ring-0 overflow-visible', className)} {...props} />
}

function CardHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return <HagiCardHeader className={cn('flex flex-col items-stretch gap-0 space-y-1.5 rounded-none p-6', className)} {...props} />
}

function CardTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return <HagiCardTitle className={cn('text-2xl font-semibold leading-none tracking-tight', className)} {...props} />
}

function CardDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return <HagiCardDescription className={cn('text-sm text-muted-foreground', className)} {...props} />
}

function CardContent({ className, ...props }: React.ComponentProps<'div'>) {
  return <HagiCardContent className={cn('p-6 pt-0', className)} {...props} />
}

function CardFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return <HagiCardFooter className={cn('flex items-center rounded-none border-t-0 bg-transparent p-6 pt-0', className)} {...props} />
}

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent }
