# Smart Cleaning

Smart Cleaning is a Home Assistant app for scheduling Dreame room cleaning directly, without voice commands. It uses motion or presence to decide when cleaning is due, prioritizes rooms, and tracks vacuuming and mopping separately.

[![Add Smart Cleaning to Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fbuuuudzik%2FHA-Smart-Cleaning)

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/buuuudzik)

## Install and configure

1. Install the [Dreame Vacuum integration](https://github.com/Tasshack/dreame-vacuum) and check that your robot supports [segment cleaning](https://github.com/Tasshack/dreame-vacuum/blob/master/custom_components/dreame_vacuum/services.yaml) and exposes a cleaning mode entity in Home Assistant.
2. Use the installation button, install **Smart Cleaning** from the app store, then start it and choose **Open Web UI**.
3. In **Settings**, choose the robot's `vacuum.*` entity and its cleaning mode `select.*` entity. Map each mode you use to an exact option exposed by the select. Configure the automation time window, dock cooldown and monitoring timeout. Use the matching active map on the robot. Disable any Dreame room-specific or Cleangenius settings that override your selected cleaning mode. Equal start and end times allow automation all day.
4. In **Rooms**, add each room using its numeric segment ID from the selected Dreame map. Assign its priority, cleaning mode and optional `binary_sensor.*` entities for motion or presence. Turn automation on for the relevant rooms and in global Settings once manual testing succeeds.
5. In **Overview**, select one or several rooms, choose a cleaning mode, then select **Add to queue**. Manual jobs are ordered by room priority within each submission and go ahead of new automatic jobs. Manual jobs bypass the schedule and occupancy checks.
6. In **Queue**, follow the current job, remove waiting jobs, or request a return to the dock. **History & logs** contains job history, per-mode statistics and execution logs.

## Room names and progress

The room display name is freely editable. You can also save the name shown on the Dreame map for reference. The numeric **Map segment ID** selects the physical room when Smart Cleaning calls Dreame.

In **Overview**, set the automation switch and time window. Room progress bars show the remaining occupied time, vacancy wait and minimum interval between attempts. For a running job, the estimated time remaining uses the average of completed runs for that room and cleaning mode when there is enough data for an estimate.

For transitional rooms such as hallways, turn on **Allow cleaning during short presence** in the room editor. Signals still count toward occupied time. A signal shorter than the configured threshold (60 seconds by default) does not block automatic cleaning or reset the vacancy timer. Once the signal reaches the threshold, it blocks new automatic jobs for the room. The filter uses the duration of Home Assistant's sensor signal.

Selecting several rooms opens an order review. Keep **Group rooms in a single robot job** enabled to send consecutive rooms with matching mode and settings together. Dreame decides when it needs the dock. Group completion is recorded for each room when reported, with the total cycle duration kept separately from individual-room averages.

## Cleaning scenes

In **Overview → Cleaning scenes**, create a named preset with a cleaning mode, ordered rooms and optional grouping. Run it from the same section to add its rooms to the queue. Scenes are included in configuration backups.

## Dreame segments and floor plan

In the room editor, select a room from the active Dreame map. If the integration exposes no map list, the numeric segment field is available. If a previously selected segment disappears or the robot switches maps, Smart Cleaning flags the assignment and blocks new tasks for it until corrected. The app verifies the segment again before sending a cleaning command.

If Home Assistant does not expose Dreame's segment-cleaning action, Smart Cleaning can use **Clean area** when the segment is mapped to a dedicated Home Assistant area. This action does not support per-task water level or pass overrides. For a suction override, Smart Cleaning can temporarily set a supported fan-speed control or suction select and restore the previous level when the robot is ready again.

In **Floor plan**, upload or paste a background photo, select a room, mark its corners and close its outline. Save the plan when you finish. The plan is included in configuration backups and is separate from the robot's navigation map. Numbered arrows show the order of assigned jobs and currently eligible automatic candidates. Estimated finish times use the room and mode's historical average for completed runs and include the configured dock wait between rooms. Automatic candidates and estimates can change as conditions change.

## Robot faults

For Matter vacuums, select the robot’s **Operational error** sensor in **Settings → Operational error sensor (optional)**. Active faults appear beside the robot status and block new cleaning jobs. Resume waits until the sensor reports that the fault has cleared.

In **History & logs → Robot faults**, see water issues, full tanks and bins, and other events the Dreame integration reports. For each type, Smart Cleaning shows the count, the last occurrence, and average elapsed time and completed room jobs between occurrences. The averages appear after two observations. Collection starts when the app is running and connected.

## Quiet hours

In **Settings → Quiet hours**, enable lower suction and set the start and end times. The schedule uses the Home Assistant time zone and can span midnight. Equal times apply all day. Choose **Quiet** or **Standard**. The setting applies to new manual and automatic tasks that include vacuuming, based on their actual start time.

## Dashboard cards

Reload the dashboard after an add-on update to load the latest installed cards. If your dashboard resource URL ends in `?v=…`, replace it once with `/local/smart-cleaning/dashboard-card.js`.

Open **Smart Cleaning → Dashboard cards** for interactive demos and copyable card configurations. In Home Assistant, add the displayed resource URL as a **JavaScript module** under **Settings → Dashboards → Resources**. Then add a **Manual** card and paste the YAML from Smart Cleaning. If Resources is hidden, enable Advanced Mode in your Home Assistant profile. Administrator controls use Home Assistant app ingress. To enable read-only system and room cards for standard users, start the updated app (or use **Reinstall card file**), add the following top-level entry to Home Assistant’s `configuration.yaml`, then restart Home Assistant Core:

```yaml
smart_cleaning:
```

The account must have read access to the configured vacuum. The cards show robot status, active rooms and last cleaning times. To restrict cards to administrators, enable **Administrator-only dashboard cards** in Smart Cleaning Settings.

The system card shows the robot, schedule, active task, queue and estimated finish, with controls for automation and scheduled hours. The room card shows occupancy, readiness and cleaning history with one-tap **Vacuum** and **Vacuum and mop** actions. Select a room before copying the room-card YAML. Demos simulate the actions locally.

## Room cleaning details

Set a room's default mode for automation and optionally override the robot's default pass count, suction level and water level. Quiet hours can cap the room's suction. For **Vacuum, then mop**, map the corresponding native option in **Settings** if it is offered by the Dreame cleaning-mode entity. Water and pass settings depend on what the robot's segment-cleaning integration supports.

Turn on **Force quiet cleaning** in Overview to use the lowest suction level for new vacuuming tasks at any time. Turn it off to resume the configured room and quiet-hour rules. If the Home Assistant area action is used and no compatible control is detected, pick the robot's suction select in Settings.

If the cleaning mode entity exposes the Dreame profiles **Auto**, **Quiet** and **Deep Clean**, Smart Cleaning also offers the available **Quick**, **Quiet**, **Low Energy** (or **Low Power**) and **AutoMop** profiles. A quiet-suction request selects **Quiet** for vacuum-only tasks and **Low Energy/Low Power** for combined cleaning when available. Sequential cleaning keeps its separate profile.

## Configuration backup

Under **Settings → Configuration backup**, download a JSON copy of the robot settings and rooms or restore one. Import replaces the configuration, preserves the job history and leaves global automation paused. A room without a segment ID can be imported and edited. Enter its actual Dreame segment ID before running it.

## How automatic cleaning works

While a room is occupied, the app accumulates time with one or more of its sensors on. A room qualifies when all its configured sensors are off, it has stayed vacant long enough, its accumulated use has reached the configured threshold, and the minimum time since its last attempt has elapsed. The app picks the eligible room with the highest priority and uses occupied time as a tie-breaker. It checks the rules again between jobs. Missing or unavailable sensors block automatic dispatch for that room.

For example, set the kitchen to priority 90, 15 minutes of use, 10 minutes vacant and a 12-hour minimum interval. Set the hallway to priority 50 and a longer minimum interval. If both rooms qualify, Smart Cleaning sends the kitchen first.

## How results are recorded

| Result | Evidence |
| --- | --- |
| Completed | The Dreame task event reported completion and the room was not reported skipped. |
| Partial | The assigned room was skipped, a return was requested before completion, or the task started and then failed or timed out. |
| Unverified | The robot provided insufficient feedback. If it started and stopped without a completion event, use the actions in History to confirm what you observed for each room. |
| Failed | Preparation failed, or the robot reported an error before cleaning started. |

### Plan room cleaning from feedback

In **History & logs → History**, select **Rate** to mark a completed room cleaning **Needed** or **Too frequent / unnecessary**. You can add, change, or clear a rating for 24 hours after the run ends. Saved ratings stay visible in history and count toward planning after that window closes. Grouped cleanings can be rated separately for each completed room.

Open **History & logs → Planning** to compare ratings from cleanings completed in the last 90 days. Suggestions use rated automatic runs in the room’s current cleaning mode. The app checks whether a small increase in the minimum interval or required room use would have delayed at least two unnecessary runs while still allowing all measured needed runs under that parameter. Older runs can contribute to the interval comparison when dispatch times are available. Room-use measurements are recorded for new automatic runs.

Review each proposed value and its supporting counts before choosing **Apply suggestion**. It updates that one room setting after confirmation. Ratings alone leave the schedule unchanged.

For single-room runs without a completion event, Smart Cleaning records a successful result after at least three minutes in the cleaning state and one minute in a ready state. Observed faults, interruptions and gaps in monitoring prevent this inference. History labels inferred results and shows the previous average for the same room and mode when available. Grouped runs still need room-level confirmation when the robot does not report completion.

The room card shows average duration and sample count per cleaning mode. Active jobs show elapsed time and estimated remaining time as soon as matching measurements are available. Estimates for grouped jobs sum the room averages. Grouped runs are excluded from room averages because the robot does not report individual room durations.

The app uses [Dreame task events](https://github.com/Tasshack/dreame-vacuum/blob/master/docs/events.md). A return to the dock alone is insufficient to confirm cleaning. Timing uses the robot-reported cleaning time when available, otherwise observed time in the cleaning state. Averages use completed runs with duration data, separately for vacuuming, mopping, and combined cleaning. The UI lists the latest 200 jobs and calculates statistics from up to 3,000 saved jobs. The diagnostic log retains up to 400 entries. Configuration and history live in the app's persistent data directory.

Smart Cleaning follows the Home Assistant language by default. Choose a language per browser in **Settings**. English is used for strings without a translation.

## Local verification

```sh
node --test tests/*.test.mjs
docker build smart_cleaning
```
