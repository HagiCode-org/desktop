import * as React from 'react'
import { Tabs as HagiTabs, TabsList as HagiTabsList, TabsTrigger as HagiTabsTrigger, TabsContent as HagiTabsContent } from '@hagicode/ui/tabs'

import { cn } from '@/lib/utils'

// Thin look layer over @hagicode/ui's Tabs: a 40px muted rail with 4px padding and flat triggers, as before.
function Tabs({ className, ...props }: React.ComponentProps<typeof HagiTabs>) {
  return <HagiTabs className={cn('block gap-0', className)} {...props} />
}

function TabsList({ className, ...props }: React.ComponentProps<typeof HagiTabsList>) {
  return (
    <HagiTabsList
      className={cn(
        'inline-flex h-10 w-fit items-center justify-center rounded-md bg-muted p-1 text-muted-foreground group-data-horizontal/tabs:h-10',
        className,
      )}
      {...props}
    />
  )
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof HagiTabsTrigger>) {
  return (
    <HagiTabsTrigger
      className={cn(
        'inline-flex h-auto flex-none items-center justify-center whitespace-nowrap rounded-sm border-0 px-3 py-1.5 text-sm font-medium text-muted-foreground ring-offset-background transition-all hover:text-muted-foreground focus-visible:border-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 dark:text-muted-foreground dark:hover:text-muted-foreground data-active:bg-background data-active:text-foreground data-active:shadow-sm dark:data-active:bg-background data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm after:hidden',
        className,
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof HagiTabsContent>) {
  return <HagiTabsContent className={cn('mt-2 flex-none text-base ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', className)} {...props} />
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
