import { useId, useState, type ReactNode } from 'react';
import { Box, FormLabel, IconButton, InputAdornment, Popover, TextField } from '@mui/material';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import ClearIcon from '@mui/icons-material/Clear';
import DateCalendar, { type DateCalendarProps } from './DateCalendar.tsx';

export interface ReferenceDatePickerProps {
  /** Selected date as `YYYY-MM-DD`, or `''` when none has been picked (the field is optional). */
  value: string;
  onChange: (value: string) => void;
  /** Latest selectable date (`YYYY-MM-DD`), normally today; the calendar greys out later days. */
  max: string;
  /** Further days the calendar greys out, with the reason (see {@link DateCalendarProps}). */
  unavailableReason?: DateCalendarProps['unavailableReason'];
  /** Spans the calendar shades, e.g. the windows of other picked dates. */
  highlights?: DateCalendarProps['highlights'];
  /** The window a day would cover, previewed on hover and shown for the selection. */
  previewWindow?: DateCalendarProps['previewWindow'];
  /** Colour of the selection in the calendar, and of a swatch beside the label. */
  accentColor?: string;
  /** Validation message to show; the field is marked invalid when set. */
  error?: string | null;
  disabled?: boolean;
  /** White text and outline for use on a dark surface. */
  contrast?: boolean;
  /** Visible label (and the accessible name); defaults to {@link REFERENCE_DATE_LABEL}. */
  label?: string;
  /** Prefix of the `data-testid`s, so several pickers on one screen stay distinguishable. */
  testId?: string;
  /** What the field shows for `value`; defaults to the date itself. */
  displayValue?: string;
  /** Width of the field in pixels, when the display needs more room than a date. */
  fieldWidth?: number;
  /**
   * Another calendar to pop up instead of the day grid (the Patterns view picks weeks, months
   * and years). Receives the callback that selects a value and closes the popover.
   */
  renderCalendar?: (select: (value: string) => void) => ReactNode;
}

export const REFERENCE_DATE_LABEL = 'Reference date';

/** Room for "YYYY-MM-DD" plus the clear and calendar buttons. */
const FIELD_WIDTH = 136;

const COMPACT_FIELD_SX = {
  '& .MuiInputBase-root': { fontSize: 13 },
  // MUI's adorned-end rule is more specific than a plain root selector, so match it exactly.
  '& .MuiOutlinedInput-root.MuiInputBase-adornedEnd': { pr: 0.5 },
  '& .MuiInputBase-input': { py: 0.5, pl: 1.25, cursor: 'pointer' },
  '& .MuiInputAdornment-root': { ml: 0 },
  '& .MuiFormHelperText-root': { mx: 0, mt: 0.25, whiteSpace: 'nowrap', fontSize: 11 },
} as const;

const ICON_BUTTON_SX = { p: 0.25 } as const;

const CONTRAST_LABEL_SX = {
  color: 'common.white',
  fontWeight: 700,
  '&.Mui-disabled': { color: 'common.white', opacity: 0.6 },
} as const;

const CONTRAST_FIELD_SX = {
  '& .MuiInputBase-root': { color: 'common.white' },
  '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.6)' },
  '& .MuiOutlinedInput-root:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'common.white' },
  '& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: 'common.white' },
  '& .MuiOutlinedInput-root.Mui-error .MuiOutlinedInput-notchedOutline': { borderColor: 'error.light' },
  '& .MuiFormHelperText-root': { color: 'error.light' },
  '& .MuiIconButton-root': { color: 'common.white' },
  '& .Mui-disabled': { color: 'rgba(255,255,255,0.6)', WebkitTextFillColor: 'rgba(255,255,255,0.6)' },
} as const;

/**
 * Optional "reference date" the look-back window is anchored on. Shows nothing until a date is
 * picked; clicking the field (or its calendar button) opens a {@link DateCalendar} in a popover,
 * capped at `max` and optionally greying out further days with the reason, and the choice is
 * displayed as `YYYY-MM-DD` regardless of the browser locale. A clear button returns the field to
 * "no date". The field itself is read-only: the calendar is the one way in, so only dates it
 * offers can be picked.
 */
export default function ReferenceDatePicker({
  value,
  onChange,
  max,
  unavailableReason,
  highlights,
  previewWindow,
  accentColor,
  error = null,
  disabled = false,
  contrast = false,
  label = REFERENCE_DATE_LABEL,
  testId = 'reference-date',
  displayValue,
  fieldWidth = FIELD_WIDTH,
  renderCalendar,
}: ReferenceDatePickerProps) {
  /** The field element the calendar pops under; state (via callback ref) so it is not a ref read during render. */
  const [anchorEl, setAnchorEl] = useState<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const labelId = useId();
  const helperId = useId();

  const openCalendar = () => {
    if (!disabled) setOpen(true);
  };
  const select = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }} data-testid={testId}>
      <FormLabel
        id={labelId}
        component="span"
        disabled={disabled}
        sx={{
          fontSize: '0.75rem',
          whiteSpace: 'nowrap',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.75,
          ...(contrast ? CONTRAST_LABEL_SX : {}),
        }}
      >
        {accentColor && (
          <Box
            component="span"
            aria-hidden="true"
            data-testid={`${testId}-swatch`}
            data-color={accentColor}
            sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: accentColor, flexShrink: 0 }}
          />
        )}
        {label}:
      </FormLabel>
      <TextField
        ref={setAnchorEl}
        value={displayValue ?? value}
        size="small"
        error={error !== null}
        helperText={error ?? undefined}
        disabled={disabled}
        onClick={openCalendar}
        sx={{ width: fieldWidth, ...COMPACT_FIELD_SX, ...(contrast ? CONTRAST_FIELD_SX : {}) }}
        slotProps={{
          htmlInput: {
            readOnly: true,
            'aria-labelledby': labelId,
            'aria-describedby': error ? helperId : undefined,
            'aria-haspopup': 'dialog',
            'data-testid': `${testId}-input`,
          },
          formHelperText: { id: helperId },
          input: {
            endAdornment: (
              <InputAdornment position="end">
                {value && (
                  <IconButton
                    aria-label={`Clear ${label.toLowerCase()}`}
                    size="small"
                    sx={ICON_BUTTON_SX}
                    disabled={disabled}
                    onClick={(e) => {
                      e.stopPropagation();
                      onChange('');
                    }}
                    data-testid={`${testId}-clear`}
                  >
                    <ClearIcon sx={{ fontSize: 14 }} />
                  </IconButton>
                )}
                <IconButton
                  aria-label="Open calendar"
                  aria-haspopup="dialog"
                  size="small"
                  sx={ICON_BUTTON_SX}
                  disabled={disabled}
                  data-testid={`${testId}-calendar`}
                >
                  <CalendarMonthIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </InputAdornment>
            ),
          },
        }}
      />
      <Popover
        open={open && !disabled}
        anchorEl={anchorEl}
        onClose={() => setOpen(false)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{
          paper: {
            role: 'dialog',
            'aria-label': `Choose ${label.toLowerCase()}`,
            sx: { p: 1.25, mt: 0.5 },
          },
        }}
      >
        {renderCalendar ? (
          renderCalendar(select)
        ) : (
          <DateCalendar
            value={value}
            max={max}
            label={label}
            unavailableReason={unavailableReason}
            highlights={highlights}
            previewWindow={previewWindow}
            accentColor={accentColor}
            onSelect={select}
          />
        )}
      </Popover>
    </Box>
  );
}
