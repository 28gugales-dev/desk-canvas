# Apple Health on the board

Health data lives only on your iPhone. A Shortcut there saves today's numbers to iCloud Drive as
`DeskCanvas/health.json`. The DeskCanvas Mac app copies the file every 5 minutes (and on menu bar → Reload), and the
Health tile reads it. The first time, macOS asks whether DeskCanvas may use iCloud Drive: click **Allow**.

Nothing leaves your Apple devices and iCloud. The board keeps one snapshot per day for the Week tab.

## 1. Build the Shortcut (iPhone → Shortcuts → +, name it "Desk Canvas Health")

For each row, add **Find Health Samples** (Type and filters as listed), then the action in the last column. Rename each
result (tap it → Rename) to the key name so step 2 is easy.

| Key         | Find Health Samples where…                                                    | Then                                              |
| ----------- | ----------------------------------------------------------------------------- | ------------------------------------------------- |
| `steps`     | Type is **Steps**, Start Date is **today**                                    | **Calculate Statistics** → Sum                    |
| `active`    | Type is **Active Energy**, Start Date is **today**                            | **Calculate Statistics** → Sum                    |
| `exercise`  | Type is **Exercise Minutes**, Start Date is **today**                         | **Calculate Statistics** → Sum                    |
| `stand`     | Type is **Stand Hours**, Start Date is **today**                              | **Count** (one sample per hour you stood)         |
| `distance`  | Type is **Walking + Running Distance**, Start Date is **today**, Unit **mi**     | **Calculate Statistics** → Sum                    |
| `flights`   | Type is **Flights Climbed**, Start Date is **today**                          | **Calculate Statistics** → Sum                    |
| `sleep`     | Type is **Sleep Analysis**, Start Date is **in the last 1 day**, Value is not **In Bed**, Value is not **Awake** | **Get Details of Health Samples** → Duration, then **Calculate Statistics** → Sum |
| `restingHR` | Type is **Resting Heart Rate**, Sort by Start Date, Order **Latest First**, Limit **1** | **Get Details of Health Samples** → Value |

Exercise, Stand and Resting HR need an Apple Watch. Without one, leave them out: the tile shows "–".

## 2. Save the numbers

1. **Current Date**, then **Format Date** → Date Format **ISO 8601**. Rename it `updated`.
2. **Dictionary**: add one Number item per key above (`steps`, `active`, …) with the matching result as its value, plus
   a Text item `updated`.
3. **Set Name** → `health.json`.
4. **Save File** → leave the folder as **Shortcuts** (iCloud Drive/Shortcuts), turn **Ask Where to Save** off and
   **Overwrite If File Exists** on. The Mac app reads it from there (or from iCloud Drive/DeskCanvas, whichever is newer).

Run it once by hand: iPhone asks for Health access (allow all the types above). Check that
`iCloud Drive/Shortcuts/health.json` appears in Files.

## 3. Run it on its own

Shortcuts → Automation → **+** → **Time of Day**. Make one for each time you want it to update (for example 8:00, 12:00,
16:00, 20:00, 23:30). Each one: Repeat **Daily**, **Run Immediately**, action **Run Shortcut → Desk Canvas Health**.

## Goals and units

The ring goals are in `src/health-data.ts` (`METRICS`): steps 10,000, move 500 kcal, exercise 30 min, sleep 8 h, stand
12 h. Change them there and run `pnpm install:wallpaper`. Sleep can arrive in hours, minutes or seconds; the board
works out which.
