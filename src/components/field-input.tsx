"use client";

import type { OverrideField } from "@/types";

type FieldInputProps = {
  field: OverrideField;
  value: unknown;
  error?: string;
  onValueChange: (nextValue: unknown) => void;
};

function normalizeInputValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2);
}

function getComplexInputRows(value: string): number {
  if (!value.trim()) return 2;
  const lineCount = value.split("\n").length;
  return Math.min(Math.max(lineCount + 1, 2), 4);
}

export function FieldInput({
  field,
  value,
  error,
  onValueChange
}: FieldInputProps): React.JSX.Element {
  const currentValue = value ?? field.defaultValue;

  if (field.enumValues && field.enumValues.length > 0) {
    const selectedValue =
      currentValue === undefined || currentValue === null
        ? field.enumValues[0]
        : String(currentValue);
    return (
      <select
        value={selectedValue}
        onChange={(event) => onValueChange(event.target.value)}
      >
        {field.enumValues.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  }

  if (field.type === "boolean") {
    const selectedBoolean =
      currentValue === undefined || currentValue === null ? "false" : String(Boolean(currentValue));
    return (
      <select
        value={selectedBoolean}
        onChange={(event) => onValueChange(event.target.value === "true")}
      >
        <option value="true">true</option>
        <option value="false">false</option>
      </select>
    );
  }

  if (field.type === "integer" || field.type === "number") {
    return (
      <>
        <input
          type="number"
          value={normalizeInputValue(currentValue)}
          onChange={(event) => {
            const next = event.target.value;
            if (!next.trim()) {
              onValueChange(undefined);
              return;
            }
            if (field.type === "integer") {
              onValueChange(Number.parseInt(next, 10));
            } else {
              onValueChange(Number.parseFloat(next));
            }
          }}
        />
        {error ? <div className="error">{error}</div> : null}
      </>
    );
  }

  if (field.type === "array" || field.type === "object") {
    const textValue = normalizeInputValue(currentValue);
    return (
      <>
        <textarea
          className="field-complex-input"
          rows={getComplexInputRows(textValue)}
          value={textValue}
          onChange={(event) => onValueChange(event.target.value)}
          placeholder='Use JSON/YAML compatible input, e.g. {"key":"value"}'
        />
        {error ? <div className="error">{error}</div> : null}
      </>
    );
  }

  return (
    <>
      <input
        type="text"
        value={normalizeInputValue(currentValue)}
        onChange={(event) => onValueChange(event.target.value)}
      />
      {error ? <div className="error">{error}</div> : null}
    </>
  );
}
