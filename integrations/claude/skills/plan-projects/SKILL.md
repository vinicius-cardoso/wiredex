---
name: plan-projects
description: Answer questions about the parts the owner has in Wiredex and plan projects with them - what is in stock and where, what they could build, what a project is missing - then create the project, its parts list and wiring, and reserve, consume or return its parts. Use for "do I have a BME280?", "what can I build with what I have?", "give me project ideas", "I want to build X, what's missing?", "reserve the parts", "I built it", "I took it apart", "I burned two of these", "tenho esse componente?", "o que dá pra montar com o que eu tenho?", "ideias de projeto", "o que falta pra montar...", "cria o projeto", "consome as peças", "desmontei". To register parts from photos, audio or video, use register-parts.
---

# Plan and build projects with Wiredex

The owner's stock is in Wiredex, behind the `wiredex` MCP tools. Answer from the stock, not
from what a bench usually has.

## Questions about stock

- One part: `find_parts`, then `read_part` for how many and where. Say the location.
- Search by function as well as by name: "a temperature sensor" may be a BME280 or a DHT22.
- `available` is what is free. Say so when a project holds the rest.
- Not in Wiredex means not registered. Say it that way: the owner may have it unregistered.

## Ideas

1. Call `stock_overview`. Ask nothing first unless the request is empty of any direction.
2. Offer three to five ideas, best fit first. For each: what it does, the main parts from
   stock, **what is missing**, and how hard it is. Say plainly which need nothing bought.
3. Check that the parts really work together before offering: voltages, buses, current, enough
   pins. Count the small things too: resistors, regulators, a supply, connectors.

## Planning one

1. List everything it needs with quantities, and compare with `stock_overview`. Show a table:
   part, need, have, missing. Offer a substitute from stock when one truly works, and say what
   changes with it.
2. **On a yes**, `create_project` with the registered parts, each with a designator (`U1`,
   `R1-R4`). Put what has to be bought in the description. A draft takes nothing from stock.
3. Report `stock` and any `line_problems`, with the link.
4. Offer the wiring. `read_wiring` gives the pins. Use pin numbers, name every net, and tell
   the owner every finding. A part without a pinout can't be checked: offer to add it from its
   datasheet with `set_pinout`. Only wire what you know from a datasheet.

## Moving stock

These change the stock. Say exactly which project, parts and quantities, and wait for a yes
to that step. A yes to one step is not a yes to the next.

| The owner says | Tool | Effect |
| --- | --- | --- |
| "reserve the parts" | `reserve_parts` | Sets them aside; the list and wiring lock |
| "I need to change it" | `cancel_reservation` | Frees them; a draft again |
| "I built it" | `mark_built` | They leave the stock |
| "I took it apart" | `dismantle` | All return to one location; it can't be undone |
| "I burned two" | `remove_stock`, `retire_unit` | Gone, outside any project |

- "Use the parts" or "consume them" for a draft is two steps, reserve and then built. One yes
  covers both when the owner said it is already built.
- A reserve that is short changes nothing. Show what is missing and the choices: buy it, use
  something else, or change the list.
- To change or rebuild something built or dismantled, use `new_revision` with `copy_of`.
- "It may have been saved" in an error: read the project before trying again.
- Deleting a project or a part is done in the app.
