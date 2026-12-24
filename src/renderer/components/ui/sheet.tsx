import * as React from 'react'
import { useTranslation } from 'react-i18next'
import {
  Sheet,
  SheetClose,
  SheetContent as HagiSheetContent,
  SheetDescription,
  SheetFooter as HagiSheetFooter,
  SheetHeader as HagiSheetHeader,
  SheetTitle as HagiSheetTitle,
  SheetTrigger,
} from '@hagicode/ui/sheet'

import { cn } from '@/lib/utils'

// The app's sheets have no close button of their own (the consumers close them), so showCloseButton is off by default.
// The overlay and surface colours come from the --shell-* tokens in index.css.
const SheetContent = React.forwardRef<React.ElementRef<typeof HagiSheetContent>, React.ComponentProps<typeof HagiSheetContent>>(
  ({ className, showCloseButton = false, ...props }, ref) => {
    const { t } = useTranslation(['ui'])

    return (
    <HagiSheetContent
      ref={ref}
      showCloseButton={showCloseButton}
      closeLabel={t('dialog.close')}
      className={cn('!border-border gap-0 bg-background data-[side=left]:max-w-none data-[side=right]:max-w-none !shadow-lg ring-0', className)}
      {...props}
    />
    )
  },
)
SheetContent.displayName = 'SheetContent'

const SheetHeader = ({ className, contentClassName, ...props }: React.ComponentProps<typeof HagiSheetHeader>) => (
  <HagiSheetHeader className={cn('items-stretch gap-0 p-0 text-left', className)} contentClassName={cn('gap-2', contentClassName)} {...props} />
)
SheetHeader.displayName = 'SheetHeader'

// The package footer is pinned to the bottom with padding; the app's footer sits after the content, unpadded, right-aligned.
const SheetFooter = ({ className, ...props }: React.ComponentProps<typeof HagiSheetFooter>) => (
  <HagiSheetFooter className={cn('mt-0 flex-col-reverse gap-0 p-0 sm:flex-row sm:justify-end sm:space-x-2', className)} {...props} />
)
SheetFooter.displayName = 'SheetFooter'

const SheetTitle = React.forwardRef<React.ElementRef<typeof HagiSheetTitle>, React.ComponentProps<typeof HagiSheetTitle>>(({ className, ...props }, ref) => (
  <HagiSheetTitle ref={ref} className={cn('text-lg font-semibold text-foreground', className)} {...props} />
))
SheetTitle.displayName = 'SheetTitle'

export { Sheet, SheetTrigger, SheetClose, SheetContent, SheetHeader, SheetFooter, SheetTitle, SheetDescription }
