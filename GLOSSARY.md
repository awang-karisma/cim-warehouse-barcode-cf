# Warehouse Barcode

An internal warehouse workstation for printing barcode labels and running Stock Opname against an imported Snapshot.

The user docs carry an English and an Indonesian copy of these terms in `docs/src/data/glossary/` (`en.json`, `id.json`); keep them in step with this file.

## Language

### Stock Opname

**Stock Opname**:
A physical count of the goods in a warehouse, compared against the quantities the books say should be there.
_Avoid_: Stock count, stocktake, inventory count

**Opname Session**:
One Stock Opname of exactly one warehouse, taken against a single Snapshot.
_Avoid_: Count session, audit

**Session Creator**:
The user who imports the **Snapshot** that starts an **Opname Session**; transferring the Counting Lock does not change the creator.

**Counting Lock**:
Control of edits to an active **Opname Session**, held by one operator and browser at a time. Its holder is not necessarily the **Session Creator**.

**Snapshot**:
The expected quantity of every item in a warehouse at a point in time, imported from a file to start an Opname Session.
_Avoid_: Baseline, stock file

**Opname Line**:
One item within an Opname Session, holding its expected quantity from the Snapshot and the quantity counted so far.
_Avoid_: Count line, row

**Scan Event**:
A single scan that adds to an Opname Line's counted quantity.
_Avoid_: Count, tap

**Blind Mode**:
An Opname Session setting that hides each Opname Line's expected quantity from the people counting, so the count is not influenced by what the books say.
_Avoid_: Hidden mode

**Pending Dispatch**:
A quantity of an item that has physically left the warehouse on an approved delivery order the books have not yet posted, so it still counts as stock in the Opname Session.
_Avoid_: Pending issue, outbound dispatch, approved dispatch

### Tracking

**Tracking Type**:
How an item's units are told apart physically: None, Lot, or Serial, or Unclassified until someone chooses. It belongs to the item, not to its category, so a medical device may be Lot-tracked.
_Avoid_: Tracking classification

**Lot Number**:
The number of a production batch, shared by every unit made in it; typical for consumables.
_Avoid_: Batch, batch number

**Serial Number**:
A number that identifies exactly one unit; typical for medical devices.
_Avoid_: SN, identifier

**Tracking Entry**:
One Lot Number or Serial Number recorded on an Opname Line with the quantity counted under it; a Serial Number's quantity is always one.
_Avoid_: Identifier, identitas

### Printing

**Media**:
The physical sheet or roll labels are printed on, such as an A4 sticker sheet or a thermal roll.
_Avoid_: Stock, paper

**Label Layout**:
The arrangement of elements (barcode, item name, price and so on) inside a single label.
_Avoid_: Design, label design

**Print Preset**:
A saved combination of Media, the grid of labels on it, and a Label Layout, chosen before printing; built-in or saved by staff.
_Avoid_: Page design, design, label preset, template

**Label Layout Template**:
A saved Label Layout that can be reused across Print Presets. Indonesian: Templat Tata Letak Label.
_Avoid_: Label preset, layout preset, label template

**Print Queue**:
The list of items, each with a number of labels, waiting to be printed.
_Avoid_: Queue list, print list

**Print Job**:
The Print Queue printed with one chosen Print Preset; changes made "for this job only" leave the saved Print Preset untouched.
_Avoid_: Print run, task

**Print Batch**:
A range of whole sheets of a Print Job sent to the printer at once, kept small enough for the browser to print reliably.
_Avoid_: Lot, page range

**Slot**:
One label position on a sheet of Media.
_Avoid_: Cell, sticker, position

**Skipped Slots**:
The Slots at the start of the first sheet left empty because that sheet was partly used before.
_Avoid_: Offset, used slots

**Helper**:
A program on a Print Station that passes a finished Print Batch from the web app to the Label Printer unchanged.

**Print Station**:
The computer running the web app with a Label Printer connected to it.

**Label Printer**:
A USB printer at a Print Station that prints labels from a Label Roll.

**Label Roll**:
Roll media with one or more labels side by side; A4 sticker sheets and audit sheets are not Label Rolls.

**Media Tracking**:
How the Label Printer finds the start of each label row on a Label Roll: continuous, gap or black mark. It is part of a Print Preset.
