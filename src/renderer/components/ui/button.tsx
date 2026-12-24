import * as React from 'react'
import { Button as HagiButton } from '@hagicode/ui/button'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

// Thin look layer over @hagicode/ui's Button. The package is a newer design (h-8, rounded-lg, soft destructive,
// press scale); these classes restore the desktop's previous look. className is merged last, so every conflict resolves
// to the desktop value.
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md border-0 text-sm font-medium ring-offset-background transition-colors duration-150 ease-in-out focus-visible:border-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:focus-visible:ring-ring active:not-aria-[haspopup]:translate-y-0 motion-safe:active:not-aria-[haspopup]:scale-100 active:duration-150 active:ease-in-out disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/90',
        destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90 dark:bg-destructive dark:hover:bg-destructive/90',
        outline:
          'border border-input bg-background hover:bg-accent hover:text-accent-foreground aria-expanded:bg-background aria-expanded:text-foreground focus-visible:border-input dark:border-input dark:bg-background dark:hover:bg-accent',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80 aria-expanded:bg-secondary',
        ghost: 'hover:bg-accent hover:text-accent-foreground aria-expanded:bg-transparent aria-expanded:text-foreground dark:hover:bg-accent',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 gap-2 px-4 py-2',
        sm: 'h-9 rounded-md px-3',
        lg: 'h-11 rounded-md px-8',
        icon: 'size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

export interface ButtonProps extends React.ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

function Button({ className, variant = 'default', size = 'default', ...props }: ButtonProps) {
  return <HagiButton variant={variant ?? undefined} size={size ?? undefined} className={cn(buttonVariants({ variant, size }), className)} {...props} />
}

export { Button, buttonVariants }
