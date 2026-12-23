<script lang="ts">
  import Choice from "../../src/svelte/Choice.svelte";
</script>

<form>
  <Choice name="plan" value="solo" title="Solo" detail="One agent at a time" checked />
  <Choice name="plan" value="crew" title="Crew" detail="Up to eight in parallel" class="w-64" />
  <Choice name="plan" value="fleet" title="Fleet" disabled />
  <Choice type="checkbox" name="extras" value="review" title="Review" detail="A second agent reads the diff" />
  <Choice type="checkbox" name="extras" value="deploy" title="Deploy" checked required aria-describedby="why" />
</form>
