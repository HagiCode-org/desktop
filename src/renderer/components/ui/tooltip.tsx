import * as React from 'react'
import { Tooltip, TooltipContent as HagiTooltipContent, TooltipProvider, TooltipTrigger } from '@hagicode/ui/tooltip'

import { cn } from '@/lib/utils'

// Popover-coloured tooltip with a border and a small shadow, as before (the package's default is an inverted tooltip
// with an arrow). The colour itself comes from --shell-tooltip-bg in index.css.
const TooltipContent = React.forwardRef<React.ElementRef<typeof HagiTooltipContent>, React.ComponentProps<typeof HagiTooltipContent>>(
  ({ className, sideOffset = 4, ...props }, ref) => (
    <HagiTooltipContent
      ref={ref}
      sideOffset={sideOffset}
      className={cn('max-w-none rounded-md border px-3 py-1.5 text-sm shadow-md [&_.shell-tooltip-arrow]:hidden!', className)}
      {...props}
    />
  ),
)
TooltipContent.displayName = 'TooltipContent'

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider }
