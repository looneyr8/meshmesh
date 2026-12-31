# Need help

A node with the Nearby screen ([ESP32-S3 with the XC4392 shield and the XC3726 screen](esp32s3-xc4392.md)) can tell
everyone on the mesh that you need help and where you are, and keep telling them until you say that you are safe.
Firmware 0.38.0 and newer.

**It is not an emergency beacon.** Nobody has to be listening, a message can get lost, and no rescue service watches the
mesh. In an emergency call 000 (112 also works from a mobile in Australia) or set off a personal locator beacon (PLB)
first. Carry a PLB in the bush. This call is one more chance beside them.

## Call for help

1. Hold **BOOT** for 5 seconds, on any page. The screen asks **Need help?** Nothing has been sent yet.
2. Let go, then hold **BOOT** again for 3 seconds. The call starts.

A click goes back, and the question goes away by itself after 20 seconds. The two holds are there so that a button
squashed in a pack does not call. **Need help...** in the menu of the home page asks the same question.
A dark screen has to be woken with a click first.

The node then sends, for everyone to read:

> NEED HELP! My position: -37.81234,144.96234 (GPS now). Please reply. #MHQ8R4-1

- It goes to the channel **#emergency**, which the node joins by itself, and to **Public**. If there is no room for the
  channel it goes to Public alone.
- Every 2 minutes at first. Once a repeater is heard passing it on, every 10 minutes, and every 30 minutes after 6 hours.
  Sooner if you walk 100 m, or when the GPS gets its first lock.
- Public gets it with the first call and then once an hour, so that the channel stays usable. Hold BOOT on the home page
  and choose the **Public** line to send it there with every call instead.
- Without a GPS lock it sends the last known position and its age, or says that the position is unknown. The GPS is
  switched on for the call.
- The call goes on after a restart or a battery change. It waits a minute first, so that you can stop it.
- The screen goes dark after 30 seconds to save the battery. A click wakes it, and so does an answer.

**Stay where you are** if you can. A position that keeps changing is harder to reach.

## Stop it

Hold **BOOT** for 3 seconds, let go, and hold it for 3 seconds again under **Are you safe?** The node sends
"ALL CLEAR. I am OK, no help needed now." three times over 5 minutes, so that people stop looking.

## When someone else calls

Nodes with this firmware wake their screen and show **NEEDS HELP** with the name, the distance and the direction. Hold BOOT for
**I can help**, which answers on the channel, and for **Show on Nearby**, where the caller is the red point. The home page
keeps a red line until the all clear, or for 2 hours after the last call.

Every other MeshCore app and node shows the call as an ordinary message, if it has that channel. An answer to the
caller that names their node (`@[Name]`) shows on their screen.

## Practise first

**Practice help call** in the menu of the home page does the same with "TEST, no help needed." It never uses #emergency
or Public. It has a channel of its own, `#manymesh-practice`, which nodes with this firmware join by themselves, and
repeaters do not pass it on. So only your own nodes within direct range show it. It ends after 5 minutes.

Do not try the real call "to see if it works": people may start looking for you.

## Before you go

- **Use the radio settings of the area you are in.** They differ between states, and a node on the wrong ones is heard by
  nobody. Most of New South Wales does not use the settings that are common in Victoria. Ask the local group:
  [eastmesh.au](https://eastmesh.au) in Victoria, [nswmesh.au](https://nswmesh.au/meshcore/frequency) in New South Wales.
  The profiles are in Settings → Radio ([networks.md](networks.md)).
- **Set your region**, if your area uses one ([regions.md](regions.md)). Some repeaters only pass on messages
  that carry it, others only those without one, so the call takes turns.
- `#emergency` is a habit of New South Wales. We found no such channel on the Victorian group's pages (December 2026), so there
  Public is the one people are likely to read. Consider setting Public to every call before a walk in Victoria.
- Check that the node hears others, that the GPS has a lock, and that the battery is full.

The words of this feature are in English in every language of the interface, because a wrong translation here could cost
someone. Checked translations are welcome.

## Over USB

`python tools/device.py --port PORT needhelp` shows the state as JSON; `"needhelp practice"`, `"needhelp stop"`,
`"needhelp public 0"` (every call) and `"needhelp public 60"` (hourly) do what the buttons do. `"needhelp start"`
starts a **real** call at once.
