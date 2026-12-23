"use client";

import { useId } from "react";
import { schemaForm, type SchemaFormOptions } from "../core/ui/schema-form";
import { render, type ReactProps } from "./view";

export type SchemaFormProps = ReactProps<SchemaFormOptions>;
/**
 * The fields of a form an agent asks for, as native, uncontrolled controls. Put it in your own `<form noValidate>`,
 * read it on submit with `readSchemaForm(form, fields)`, and pass the `errors` that gives back in here.
 */
export function SchemaForm({ className, idPrefix, ...p }: SchemaFormProps) {
  const id = useId();
  return render(schemaForm({ ...p, idPrefix: idPrefix ?? id, class: className }));
}
