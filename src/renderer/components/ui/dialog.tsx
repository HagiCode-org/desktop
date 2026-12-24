import * as React from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  Dialog,
  DialogClose,
  DialogContent as HagiDialogContent,
  DialogDescription,
  DialogHeader as HagiDialogHeader,
  DialogFooter as HagiDialogFooter,
  DialogPortal,
  DialogTitle as HagiDialogTitle,
  DialogTrigger,
} from '@hagicode/ui/dialog'

import { cn } from '@/lib/utils'

// The overlay and surface colours come from the --shell-* tokens in index.css. Here we keep the app's dialog layout:
// 24px padding, an 8px radius, a plain border with no ring, and the close button at the top right (localised label).
const DialogContent = React.forwardRef<React.ElementRef<typeof HagiDialogContent>, React.ComponentProps<typeof HagiDialogContent>>(
  ({ className, children, ...props }, ref) => {
    const { t } = useTranslation(['ui'])

    return (
      <HagiDialogContent
        ref={ref}
        showCloseButton={false}
        closeLabel={t('dialog.close')}
        className={cn(
          'max-h-none w-full gap-4 overflow-visible rounded-lg border !border-border bg-background p-6 text-base text-foreground !shadow-lg ring-0 sm:rounded-lg',
          className,
        )}
        {...props}
      >
        {children}
        <DialogClose className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground">
          <X className="h-4 w-4" />
          <span className="sr-only">{t('dialog.close')}</span>
        </DialogClose>
      </HagiDialogContent>
    )
  },
)
DialogContent.displayName = 'DialogContent'

const DialogHeader = ({ className, ...props }: React.ComponentProps<typeof HagiDialogHeader>) => (
  <HagiDialogHeader className={cn('gap-0 space-y-1.5 text-center sm:text-left', className)} {...props} />
)
DialogHeader.displayName = 'DialogHeader'

const DialogFooter = ({ className, ...props }: React.ComponentProps<typeof HagiDialogFooter>) => (
  <HagiDialogFooter className={cn('-mx-0 -mb-0 flex-col-reverse gap-0 rounded-none border-t-0 bg-transparent p-0 sm:flex-row sm:justify-end sm:space-x-2', className)} {...props} />
)
DialogFooter.displayName = 'DialogFooter'

const DialogTitle = React.forwardRef<React.ElementRef<typeof HagiDialogTitle>, React.ComponentProps<typeof HagiDialogTitle>>(({ className, ...props }, ref) => (
  <HagiDialogTitle ref={ref} className={cn('text-lg font-semibold leading-none tracking-tight', className)} {...props} />
))
DialogTitle.displayName = 'DialogTitle'

export { Dialog, DialogPortal, DialogClose, DialogTrigger, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription }
