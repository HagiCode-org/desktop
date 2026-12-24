import * as React from 'react'
import { Alert as HagiAlert, AlertTitle as HagiAlertTitle, AlertDescription as HagiAlertDescription } from '@hagicode/ui/alert'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

// Thin look layer over @hagicode/ui's Alert: a padded block with the icon pinned to the top-left, as before.
const alertVariants = cva(
  'relative block w-full rounded-lg border p-4 text-base text-left [&>svg~*]:pl-7 [&>svg+div]:translate-y-[-3px] [&>svg]:absolute [&>svg]:left-4 [&>svg]:top-4 [&>svg]:text-foreground *:[svg]:translate-y-0',
  {
    variants: {
      variant: {
        default: 'bg-background text-foreground',
        destructive: 'border-destructive/50 bg-transparent text-destructive dark:border-destructive [&>svg]:text-destructive',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

export interface AlertProps extends React.ComponentProps<typeof HagiAlert>, VariantProps<typeof alertVariants> {}

function Alert({ className, variant, ...props }: AlertProps) {
  // The variant is passed on too: an unknown one (e.g. "warning") then gets only the base classes, as the local Alert did.
  return <HagiAlert variant={variant} className={cn(alertVariants({ variant }), className)} {...props} />
}

function AlertTitle({ className, ...props }: React.ComponentProps<typeof HagiAlertTitle>) {
  return <HagiAlertTitle className={cn('mb-1 font-medium leading-none tracking-tight', className)} {...props} />
}

function AlertDescription({ className, ...props }: React.ComponentProps<typeof HagiAlertDescription>) {
  return <HagiAlertDescription className={cn('text-sm text-current [&_p]:leading-relaxed [&_p:not(:last-child)]:mb-0', className)} {...props} />
}

export { Alert, AlertTitle, AlertDescription }
