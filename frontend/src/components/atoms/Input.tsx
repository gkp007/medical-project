import React, { useState } from 'react';

function useNumericInputBehavior(
  type: string | undefined,
  value: React.InputHTMLAttributes<HTMLInputElement>['value'],
  onFocus?: React.FocusEventHandler<HTMLInputElement>,
  onBlur?: React.FocusEventHandler<HTMLInputElement>,
  onChange?: React.ChangeEventHandler<HTMLInputElement>
) {
  const isNumber = type === 'number';
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState('');

  if (!isNumber || value === undefined) {
    return { value, onFocus, onBlur, onChange };
  }

  return {
    value: isFocused ? draft : value,
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => {
      setIsFocused(true);
      const str = value === null || value === undefined ? '' : String(value);
      setDraft(str === '0' ? '' : str);
      onFocus?.(e);
    },
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      setIsFocused(false);
      onBlur?.(e);
    },
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      setDraft(e.target.value);
      onChange?.(e);
    },
  };
}

export const NumericInput: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({
  type = 'number',
  value,
  onFocus,
  onBlur,
  onChange,
  placeholder,
  ...props
}) => {
  const numericProps = useNumericInputBehavior(type, value, onFocus, onBlur, onChange);
  return (
    <input
      type={type}
      placeholder={placeholder ?? (type === 'number' ? '0' : undefined)}
      {...props}
      {...numericProps}
    />
  );
};

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  required?: boolean;
  isAbnormal?: boolean;
  error?: string;
  helperText?: string;
}

export const Input: React.FC<InputProps> = ({
  label,
  required,
  isAbnormal,
  error,
  helperText,
  className = '',
  id,
  type,
  value,
  onFocus,
  onBlur,
  onChange,
  ...props
}) => {
  const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);
  const abnormalClass = isAbnormal ? 'abnormal' : '';
  const numericProps = useNumericInputBehavior(type, value, onFocus, onBlur, onChange);

  return (
    <div className="form-group">
      {label && (
        <label htmlFor={inputId} className="form-label">
          {label}
          {required && <span className="required">*</span>}
        </label>
      )}
      <input
        id={inputId}
        type={type}
        className={`input-control ${abnormalClass} ${className}`.trim()}
        {...props}
        {...numericProps}
      />
      {error && <span style={{ color: 'var(--color-danger)', fontSize: 'var(--font-size-xs)' }}>{error}</span>}
      {helperText && !error && <span className="text-caption">{helperText}</span>}
    </div>
  );
};
