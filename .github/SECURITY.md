# Security

## Report a vulnerability

[Report it here](https://github.com/Veynode/veynode/security/advisories/new), in English or Chinese. Only we see it. Please do not open a public issue for it.

Say what somebody could do with it, in which version (`vn version`) and on which system, and how to see it happen. Leave out passwords, keys and other people's data: if they are needed to show it, say so first.

What happens then:

- You get an answer within 5 days that somebody has read it.
- You hear whether it is confirmed, and when to expect a fix.
- When the fix is out, we publish what was wrong, which versions had it and what to do, and name you if you like.

Please keep it to yourself until then, or until 90 days after your report. If it is already being used against people, say so in the title: that goes first.

There is no paid bounty.

## Which versions get fixes

The newest one. Fixes come as a new version, which Veynode installs by itself unless that is turned off in Settings.

## What belongs here

- The program `vn` (`@veynode/cli`), its web app and `vn desktop`
- The gateway, at veynode.com or one of your own, and the encryption between devices
- The install scripts and the updates
- An agent, a web page or an App that gets around a question or a limit that Veynode sets

A fault in an agent, an MCP server or an App by somebody else is best reported to whoever makes it. If Veynode makes it worse, tell us too.

These are known, and not vulnerabilities by themselves:

- In the mode Bypass permissions an agent acts without asking. That is what the mode is for.
- Whoever serves the web app could change it. [A gateway of your own](https://veynode.com/self-hosting) is the answer to that.
- Programs that run as you on your computer can read what you can, also the files in `~/.veynode`.

## Testing

Use your own computers and accounts. Do not read, change or delete what belongs to others, do not overload the gateway at veynode.com, and stop when you have seen enough to show the problem. Whoever keeps to this in good faith need not fear legal steps from us.
