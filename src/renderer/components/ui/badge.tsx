import * as React from 'react'
import { Badge as HagiBadge } from '@hagicode/ui/badge'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

// Thin look layer over @hagicode/ui's Badge: pill shape, semibold text and solid status colours as before.
const badgeVariants = cva(
  'inline-flex h-auto w-fit items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-normal transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 overflow-visible',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground hover:bg-primary/80',
        secondary: 'border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80',
        destructive: 'border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/80',
        outline: 'text-foreground',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

// The package renders a <span> (the local one rendered a <div>); inline-flex keeps the layout the same.
// The package also offers success/warning/info/... variants; the app only uses the four local ones, so the wrapper's type keeps just those.
export type BadgeProps = Omit<React.ComponentProps<typeof HagiBadge>, 'variant'> & VariantProps<typeof badgeVariants>

function Badge({ className, variant, ...props }: BadgeProps) {
  // Passed on so the package applies the matching variant; our classes then override its colours (tailwind-merge keeps the last).
  return <HagiBadge variant={variant} className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge, badgeVariants }
