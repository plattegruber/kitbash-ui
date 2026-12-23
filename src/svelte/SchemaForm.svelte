<script lang="ts">
  // The fields of a form an agent asks for, as native, uncontrolled controls. Put it in your own <form novalidate>,
  // read it on submit with readSchemaForm(form, fields), and pass the `errors` that gives back in here.
  import { schemaForm, type SchemaFormOptions } from "../core/ui/schema-form";
  import View from "./View.svelte";

  let { idPrefix, ...props }: SchemaFormOptions = $props();
  const id = $props.id();
</script>

<View node={schemaForm({ ...props, idPrefix: idPrefix ?? id })} />
