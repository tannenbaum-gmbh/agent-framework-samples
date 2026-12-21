# Foundry, piece by piece

An interactive, six-chapter architecture field guide to Microsoft Foundry
Agent Service setup. It distinguishes Basic from Standard setup, the current
account/project capability settings model from the legacy capability-host
resource, and Foundry IQ integrations from built-in File Search.

## Run

Open `index.html` in a browser, or serve this directory with any static web
server. It has no build step, dependencies, backend, or external runtime
assets. Keyboard navigation: Left/Right for previous/next, Home/End for the
first/last chapter.

Run focused rendering and keyboard regression tests with Node.js:

```bash
node --test presentations/foundry-components/presentation.test.mjs
```

## Evidence and scope

Microsoft Learn was checked on **18 December 2026**. Product behavior and
preview status can change. In particular, Microsoft documents the older
capability-host API as a legacy reference and points new configuration to
capability settings; the presentation calls out the different inheritance
semantics rather than treating the terms as interchangeable.

The site describes documented product behavior, not a live tenant. The Foundry
IQ MCP connection, role assignments, network access, and resource lifecycle
must still be configured and verified for a real deployment.
