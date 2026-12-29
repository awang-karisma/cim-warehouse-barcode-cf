# Warehouse Barcode

An internal warehouse workstation for printing barcode labels and running Stock Opname against an imported Snapshot.

The user docs carry an English and an Indonesian copy of these terms in `docs/src/data/glossary/` (`en.json`, `id.json`); keep them in step with this file.

## Language

### Stock Opname

**Stock Opname**:
A physical count of goods in a warehouse, reconciled with unposted arrivals and departures to establish the correct stock balance for Accurate.
_Avoid_: Stock count, stocktake, inventory count

**Opname Session**:
One Stock Opname of exactly one warehouse, taken against a single Snapshot.
_Avoid_: Count session, audit

**Session Independence**:
Each **Opname Session** starts from its own **Snapshot** and does not inherit counting decisions or tracking records from a previous session. The shared item catalog is for item lookup and printing.

**Submitted Session**:
An **Opname Session** awaiting verification, with its counts and recorded movements locked against editing.

**Verified Session**:
An **Opname Session** whose result has been accepted by an authorized reviewer or through **Session Replacement**. Ordinary edits require a return to counting.

**Accurate Import**:
The workbook for entering a verified revision's reconciled stock into Accurate. It contains no Expiration Dates and does not prove that Accurate processed the result.

**Stok Opname Form**:
The human-readable workbook for a **Verified Session** showing each item's result, tracking and discrepancy notes. It is not an **Accurate Import**.

**Session Replacement**:
An authorized operator's final acceptance of the results in an edited **Stok Opname Form** in place of the prior verified results.

**Reconciliation Report**:
The review workbook for a verified revision, including physical counts, movement evidence and tracking provenance. It is not an Accurate import file.

**Session Creator**:
The user who imports the **Snapshot** that starts an **Opname Session**; transferring the Counting Lock does not change the creator.

**Session Contributor**:
A user who creates an **Opname Session** or contributes to its counting, tracking, or movement records. Verifying one's own contributed session requires self-approval authority.

**Counting Lock**:
Control of edits to an active **Opname Session**, held by one operator and browser at a time. Its holder is not necessarily the **Session Creator**.

**Snapshot**:
The expected quantity of every item in a warehouse at a point in time, imported from a file to start an Opname Session.
_Avoid_: Baseline, stock file

**Tracking Reference**:
The Lot Numbers, Serial Numbers, quantities and available Expiration Dates recorded in Accurate at the **Snapshot** cutoff. These are accounting references for the current session, not observations of physical stock.

**Previous Results**:
Lot Numbers, Serial Numbers and available Expiration Dates from an earlier Stock Opname, offered as suggestions rather than evidence of current stock.

**Opname Line**:
One item within an Opname Session, holding its expected quantity from the Snapshot and the quantity counted so far.
_Avoid_: Count line, row

**Scan Event**:
A single scan that adds to an Opname Line's counted quantity.
_Avoid_: Count, tap

**Last Scan**:
The most recent **Scan Event** in the Counting step, shown as a card under the scan input; a Lot Number, Serial Number or Expiration Date saved there attaches to that scan's already counted quantity instead of counting again.
_Avoid_: Current item, active item

**Blind Mode**:
An **Opname Session** setting that hides each **Opname Line**'s expected quantity and **Tracking Reference** from the people counting, so the physical count is not influenced by what the books say.
_Avoid_: Hidden mode

**Pending Receipt**:
A quantity physically received at the warehouse but not yet posted as incoming stock in Accurate.

**Pending Dispatch**:
A quantity of an item that has physically left the warehouse with a **Delivery Receipt** but has not yet been recorded as an outgoing transaction in Accurate. It may be recorded for any **Tracking Type**; its individual Lot Numbers, Serial Numbers and Expiration Dates are optional.
_Avoid_: Pending issue, outbound dispatch, approved dispatch

**Verified Pending Dispatch**:
A **Pending Dispatch** whose receipt and quantity have been accepted as part of verification of its **Opname Session**.

**Physical Quantity**:
The quantity of an item physically present in the warehouse during an **Opname Session**, regardless of whether its tracking information was recorded.

**Fully Dispatched**:
An item with no physical stock recorded whose expected quantity is entirely accounted for by verified **Pending Dispatches**.

**Reconciled Quantity**:
The **Physical Quantity** plus **Pending Dispatches** minus **Pending Receipts** for the item. After **Session Replacement**, the accepted result takes precedence over this calculation.

**Quantity Variance**:
The difference between an item's **Reconciled Quantity** and its expected quantity in the **Snapshot**. A nonzero variance may be a legitimate inventory difference rather than an incorrect count.

**Delivery Receipt**:
Paperwork documenting goods sent to a customer, including urgent deliveries made before the corresponding transaction is entered in Accurate.
_Avoid_: Delivery order (when referring to the receipt alone)

### Tracking

**Tracking Type**:
How an item's units are told apart physically: None, Lot, or Serial, or Unclassified until established. The classification for an **Opname Session** is independent of classifications in prior sessions.
_Avoid_: Tracking classification

**Lot Number**:
The number of a production batch, shared by every unit made in it; typical for consumables.
_Avoid_: Batch, batch number

**Expiration Date**:
The date after which an item is no longer valid for use according to its manufacturer; recorded with tracking information for items that have an expiration date.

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
Roll media with one or more labels side by side; A4 sticker sheets are not Label Rolls.

**Test Print**:
A print made from a Print Preset without any Print Queue items, to check the Print Preset against real Media before printing labels.
_Avoid_: Calibration print, sample print

**Layout Test**:
A **Test Print** that fills every Slot with the Label Layout using fixed sample text and a sample barcode.
_Avoid_: Dummy print, mock print

**Alignment Test**:
A **Test Print** that marks only the corners of every Slot, to show whether the Slots land on the physical labels of the Media.
_Avoid_: Margin test, corner test

**Media Tracking**:
How the Label Printer finds the start of each label row on a Label Roll: continuous, gap or black mark. It is part of a Print Preset.
