import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { ConsoleState, ConsoleTransportStatus } from '../../../shared/console-types.js'

/** Most recent output lines kept in the overlay scrollback. Older lines are dropped. */
export const CONSOLE_SCROLLBACK_LIMIT = 200

export interface ConsoleSliceState {
  visible: boolean
  lines: string[]
  transportStatus: Record<string, ConsoleTransportStatus>
  shortcutRegistered: boolean
  accelerator: string
}

const initialState: ConsoleSliceState = {
  visible: false,
  lines: [],
  transportStatus: {},
  shortcutRegistered: false,
  accelerator: '',
}

const consoleSlice = createSlice({
  name: 'console',
  initialState,
  reducers: {
    setConsoleVisible: (state, action: PayloadAction<boolean>) => {
      state.visible = action.payload
    },
    appendConsoleLines: (state, action: PayloadAction<string[]>) => {
      state.lines.push(...action.payload)
      if (state.lines.length > CONSOLE_SCROLLBACK_LIMIT) {
        state.lines.splice(0, state.lines.length - CONSOLE_SCROLLBACK_LIMIT)
      }
    },
    setConsoleTransportStatus: (state, action: PayloadAction<{ id: string; status: ConsoleTransportStatus }>) => {
      state.transportStatus[action.payload.id] = action.payload.status
    },
    setConsoleState: (state, action: PayloadAction<ConsoleState>) => {
      state.visible = action.payload.visible
      state.shortcutRegistered = action.payload.shortcutRegistered
      state.accelerator = action.payload.accelerator
      state.transportStatus = { ...action.payload.transports }
    },
  },
})

export const { setConsoleVisible, appendConsoleLines, setConsoleTransportStatus, setConsoleState } = consoleSlice.actions

export default consoleSlice.reducer
