import * as React from 'react'
import { Table, TableBody, TableCaption, TableFooter, TableHeader, TableRow, TableHead as HagiTableHead, TableCell as HagiTableCell } from '@hagicode/ui/table'

import { cn } from '@/lib/utils'

// Cells keep the app's denser-free spacing: 16px padding, 48px header rows, wrapping text.
const TableHead = React.forwardRef<HTMLTableCellElement, React.ComponentProps<typeof HagiTableHead>>(({ className, ...props }, ref) => (
  <HagiTableHead ref={ref} className={cn('h-12 px-4 whitespace-normal align-middle font-medium text-muted-foreground', className)} {...props} />
))
TableHead.displayName = 'TableHead'

const TableCell = React.forwardRef<HTMLTableCellElement, React.ComponentProps<typeof HagiTableCell>>(({ className, ...props }, ref) => (
  <HagiTableCell ref={ref} className={cn('p-4 whitespace-normal align-middle', className)} {...props} />
))
TableCell.displayName = 'TableCell'

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption }
