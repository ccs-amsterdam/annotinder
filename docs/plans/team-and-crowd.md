# Plan: a team or a crowd

Status: decided, not built. Replaces §7 of
[when-a-unit-is-done.md](when-a-unit-is-done.md) and the join and
distribution model of [joining-and-distribution.md](joining-and-distribution.md)
and [study-in-three-steps.md](study-in-three-steps.md) §3–§4.

## 1. The one fixed setting: who are the coders

When making a study:

- **A team of known coders**: you decide who the coders are, and they sign
  in with their email address.
- **A crowd of (pseudo)anonymous coders**: you share an invitation link,
  and anyone can join. The link can carry a participant id.

It is frozen when the study is made (before the first deploy) and never
changes. To change it, copy the study:

- **Copy a study**: choose what to copy (the design and/or the units), then
  the normal new-study dialog, where the team or crowd choice is free.

The two kinds are clearly apart:

- **The studies list** shows which a study is.
- **The coder's own page** (their list of studies) shows their team
  studies, and the crowd studies known to this device.

**Settings** holds the maximum number of coders: signed-in coders for a
team, coders for a crowd.

Everything about how units go out is on the **Coders page** and can change
while the study runs (§3, §4).

## 2. Security per study

The second factor and step-up (a recent sign-in) for sensitive actions are
**optional per study**:

- chosen when making the study, off by default;
- changeable later by the study's admins.

Many studies are not sensitive, and a second factor is a real barrier for
students. Server admin work keeps its second factor.

## 3. A team

- **Coders have an email address.** Adding coders: paste a list of
  addresses. A coder's email address can be changed.
- **No sign-up, no general link.** Each coder signs in.
- **Coder sets** in the units hold only email addresses. Importing one
  makes those coders, with those units. Part sets are as now.

**At the top of the Coders page: how are units assigned to coders?**

### 3.1 I assign them

- **A table at the top**: one row per number of coders a unit has (0 to the
  coders per unit), with columns **unassigned**, **assigned** and **done**.
- **Coders per unit**: a setting.
- **Test units**: the number per kind, and **Assign test units** (none yet)
  or **Reassign test units** (§5).
- **The coders list** below, on the same page. Per coder: their units,
  done and left (as now), and the number of **uncoded** units with **+**
  and **−**:
  - **−** is off when the coder has no uncoded units; **+** is off when no
    unassigned unit can go to this coder;
  - clicking one opens a popover: a number, with +10 / −10 and all;
  - changes are a draft until **Save**. The changed numbers show in colour
    (added, removed) with the change (+n / −n) below. Leaving the page asks:
    save, revert or stay.
- **Distribute units over the selected coders (all)**: with coders
  selected, "(all)" becomes their number. A popover with the way:
  - divide evenly;
  - first to the coders with the fewest uncoded units left.

  It always keeps to the coders per unit.

### 3.2 Automatically divide units

- **The divide numbers**: min and max coders per unit, units in a batch
  (as built), each with a help icon (§8).
- **Max units per coder**: a default, and **Set a custom max** for the
  selected coders (stored on the coder; no extra database call when
  handing out units).
- **The coders list**: units coded, and each coder's max. No uncoded-units
  column.

### 3.3 Switching between the two

Allowed, with a warning:

- **I assign → automatically**: the assigned units a coder hasn't coded go
  back. Switching back means assigning them again.
- **Automatically → I assign**: no harm. Units a coder coded stay theirs;
  the rest are unassigned.

## 4. A crowd

- **No adding coders by hand, no sign-in**, no names or email addresses.

**At the top of the Coders page:**

1. **Assign coders to unit groups?** (default no)
   - **Yes**: each group gets its own set of units, with its own selection
     and order. Help: "Use this if you expect the unit sets to affect the
     answers or the coders, and you want to analyse or control for it. You
     can also use the group names in the Questions editor."
   - **No**: off while groups exist ("Remove the groups first"). Groups
     imported with the units turn it on.
2. **How are units divided?**
   - **Everyone codes all units** ("in their group" with groups);
   - **Automatically divide units** ("within their group" with groups):
     the divide numbers, as in §3.2.
3. **How do coders take part?**
   - **Individual links with a participant id**: coders can be linked across
     studies or to a panel company. The parameter is `participant_id` by
     default; you can rename it and add a pattern the id must match. A link
     without it doesn't work. Help: the same link on another device gets
     the "this link was used on another device" message; on their own
     device they continue there or make a transfer link; a lost device means
     starting over; someone who didn't start it contacts the researcher.
   - **A single link**: anyone with the link can take part.
- **A contact email address** in Settings, shown to coders where they need
  it (this message, the closed states).

### 4.1 Groups

- **Group sets**: the units can have several, each a column with a name
  (for example `framing`, `topic`). A unit with no value in a group set is
  for every group of it.
- **A coder gets a group in each group set.** Their units: those that match
  their group in every group set where the unit has a value.
- **When:** at the coder's first unit block, so coders screened out before
  it never take a place.
- **Balanced:** the group with the fewest places taken first. A place counts
  while the coder is active or finished; time to finish frees it. With
  several group sets: a setting to balance each set, or the combinations.
- **In the design:** `$coder.groups.<name>` (always this form, also with one
  group set), for example in "Only for some coders". Random groups stay a
  design variable and never select units.
- **On the Coders page:** the groups as on the Units page (a dropdown when
  there are many; also on the Units page). Clicking one filters the coders
  table.
- **(Re)assign groups** dialog:
  - import them with the units;
  - make them on the Units page (see units-as-data.md);
  - **divide the units into groups at random**: a list of group names or a
    number of groups, and the groups per unit.

### 4.2 URL parameters

- **As now**: URL parameters in the Study entry are design values
  (`$session.<name>`). No change.
- **New, crowd only: coder details from the URL.** A parameter can be a
  coder detail instead: not usable in the design. A **personal data**
  toggle decides whether the coder details endpoint returns it without the
  sensitive scope.

## 5. Test units

- **For handing out, a test unit means "all coders"** instead of the coders
  per unit.
- **Assign or reassign them any time**, also from the Units page (change a
  unit's kind in its menu; make gold answers and practice messages there).
- **Back to normal units**: a unit that has more coders than the coders per
  unit simply keeps them.
- **"Make n test units"** without choosing which: the n units with the most
  coders.

## 6. Ids

- **Coder id**: internal, random, never changed (as now).
- **Pseudo-ID** (renamed from pseudonym; "pseudonym" goes as a word): what
  researchers see and download. From the participant id when there is
  one; otherwise generated. **Editable, with a warning**: it works as a
  real, unique id, so changing it can break existing analyses.
- **The participant id** is also kept as a coder detail. It is the
  researcher's responsibility that it is pseudonymous (as for panel ids);
  the privacy statement says what is stored.

## 7. The Coders page

- **No sessions tab.** A column on the coders table (the last session, or
  "coding now"), and **Sessions…** in the row menu for the full list.

## 8. Help icons, everywhere

One pattern: an icon always opens a short popover; when there is a help
topic, the popover ends with **More in help**.

## 9. What goes

- The join setting and its changes (sign in on/off, the Keep/Block
  question); sign-up and its link. A general coder sign-up (coders saying
  what they want to code, researchers adding them from it) can come later,
  as its own plan.
- Mixed, the per-coder way, links per way, `coders_other_way`.
- Random groups' `units` (links to condition sets) and the `condition_set`
  column: group sets replace them.
- The distribution parts of Settings and the new-study dialog (only team or
  crowd, and the security choice, stay there).

## 10. The upgrade

- The released version (0.10) has expert coders and a crowd in the design
  (`session.invite.mode`): **expert → team**, **crowd → crowd**.
  - Expert coders without an email address stay, but can't continue until
    the researchers give them one.
  - Expert coders' links (a link per coder, picking a name) go: team coders
    sign in.
- What 0.11 built and this plan removes (Mixed, links per way, the join
  setting) was never released: no data to upgrade beyond test servers.
- Random groups that select units (0.10's `selectsUnits`): in a crowd, a
  group set of the same name, and the design's conditions on them read
  `$coder.groups.<name>`; in a team, a deploy issue asks to remove them.
- Check what else 0.10 has that this touches before building.

## 11. Order of work

1. Team or crowd at creation, frozen; copy a study; the studies list;
   the coder's own page; the upgrade (§1, §9, §10).
2. Security per study (§2).
3. Team Coders page: I assign (§3.1), automatically (§3.2), switching
   (§3.3), max units per coder.
4. Crowd Coders page: the three questions, links and participant id,
   contact email (§4).
5. Group sets: assignment, balancing, `$coder.groups`, the dialog (§4.1).
6. Test units (§5), ids (§6), sessions (§7), help icons (§8), URL coder
   details (§4.2).
7. Words, help, guide, docs, CHANGELOG and tests with each step; a quality
   pass; all tests including e2e.
