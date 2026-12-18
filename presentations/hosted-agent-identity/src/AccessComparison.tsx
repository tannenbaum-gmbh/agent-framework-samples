import { Fragment, useState } from 'react';
import { accessComparison, accessSchemeEntries, accessSettings, endpointRules, sources } from './content';
import type { SourceId } from './content';
import { accessPythonExamples, inspectEndpointExample, workloadPythonExamples } from './accessExamples';
import type { Scheme } from './scenarios';
import { endpointStages } from './scenarios';
import EndpointWalkthrough from './EndpointWalkthrough';
import type { EndpointWalkthroughProps } from './EndpointWalkthrough';

const schemes: Scheme[] = ['AzureRbac', 'AgentBlueprint'];
const views = ['Compare', 'Configure', 'Python'] as const;
type View = typeof views[number];

function Reference({ id }: { id: SourceId }) {
  return <a className="source-link" href={sources[id].url} target="_blank" rel="noreferrer">{sources[id].title} ↗</a>;
}

function CodeBlock({ label, code }: { label: string; code: string }) {
  const [copyState, setCopyState] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle');
  const lines = code.split('\n');
  const copy = async () => {
    setCopyState('copying');
    try {
      await navigator.clipboard.writeText(code);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };
  return <div className="access-code">
    <div className="access-code-toolbar"><span>{label}</span><button onClick={copy} disabled={copyState === 'copying'} aria-label={`Copy ${label}`}>{copyState === 'copied' ? 'Copied' : 'Copy code'}</button></div>
    <pre className="code-example"><code aria-label={label}>{lines.map((line, index) => <Fragment key={index}>{line.startsWith('scope = ') ? <mark>{line}</mark> : line}{index < lines.length - 1 ? '\n' : ''}</Fragment>)}</code></pre>
    <p className="access-copy-feedback" role={copyState === 'failed' ? 'alert' : 'status'} aria-label={`${label} copy result`}>{copyState === 'copied' ? `${label} copied.` : copyState === 'failed' ? 'Copy failed. Select and copy the code manually.' : ''}</p>
  </div>;
}

export default function AccessComparison({ scheme, onSchemeChange, walkthrough }: { scheme: Scheme; onSchemeChange: (scheme: Scheme) => void; walkthrough: EndpointWalkthroughProps }) {
  const [view, setView] = useState<View>('Compare');
  const [focusStep, setFocusStep] = useState(false);
  const stage = endpointStages[walkthrough.step];
  const rows = focusStep ? accessComparison.filter((row) => row.stage === stage.id) : accessComparison;

  return <section className="access-comparison" aria-labelledby="access-title">
    <div className="access-intro"><span className="eyebrow">Boundary 01 / Configuration field guide</span><h2 id="access-title">Two gates, side by side.</h2>
      <p>Same endpoint. Both use Microsoft Entra. Compare who configures each gate, what the client requests, and which permissions remain separate.</p></div>
    <div className="access-tabs" role="tablist" aria-label="Access comparison views">
      {views.map((item, index) => <button key={item} role="tab" id={`access-tab-${item}`} aria-controls="access-panel" aria-selected={view === item} tabIndex={view === item ? 0 : -1} onClick={() => setView(item)} onKeyDown={(event) => {
        let next: number;
        if (event.key === 'ArrowRight') next = (index + 1) % views.length;
        else if (event.key === 'ArrowLeft') next = (index + views.length - 1) % views.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = views.length - 1;
        else return;
        event.preventDefault();
        setView(views[next]);
        event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
      }}>{item}</button>)}
    </div>
    <div className="access-scheme-headings">
      {schemes.map((item) => <div key={item} data-active={scheme === item}>
        <h3>{item}{item === 'AgentBlueprint' && <small>PREVIEW</small>}</h3>
        <button aria-pressed={scheme === item} onClick={() => onSchemeChange(item)} aria-label={`Inspect ${item} in simulator`}>{scheme === item ? 'Selected in simulator' : 'Select in simulator'}</button>
      </div>)}
    </div>
    <div role="tabpanel" id="access-panel" aria-labelledby={`access-tab-${view}`} tabIndex={0} className="access-panel">
      {view !== 'Compare' && <div className="access-step-focus"><span>Following step {walkthrough.step + 1}: <strong>{stage.title}</strong></span><button className="text-control" onClick={() => setView('Compare')}>Return to guided comparison</button></div>}
      {view === 'Compare' && <>
        <EndpointWalkthrough {...walkthrough} paired />
        <div className="access-step-focus"><span>Following step {walkthrough.step + 1}: <strong>{stage.title}</strong></span><label className="toggle"><input type="checkbox" checked={focusStep} onChange={(event) => setFocusStep(event.target.checked)} /><span>Show only this step’s comparison rows</span></label></div>
        <div className="access-rows">
          {rows.map((row) => <section className="access-row" key={row.label} aria-label={row.label} data-current-step={row.stage === stage.id}>
            <div className="access-row-heading"><h4>{row.label}{row.stage === stage.id && <small className="access-current-label">CURRENT CHECK</small>}</h4><Reference id={row.source} /></div>
            <div className="access-pair">{schemes.map((item) => <div key={item} data-active={scheme === item}><span className="access-mobile-label">{item}</span><p>{row[item]}</p></div>)}</div>
          </section>)}
        </div>
        <p className="access-note"><strong>Scope is not audience.</strong> The requested OAuth scope and the resulting token’s <code>aud</code> claim are different concepts. <code>access_agent</code> is a permission name, not a token audience.</p>
      </>}
      {view === 'Configure' && <>
        <p className="access-note"><strong>Shared prerequisites.</strong> A deployed agent with Responses enabled. Record its OpenAI-compatible base URL, tenant ID, caller app ID, and blueprint client ID separately. Agent updates require Foundry User or equivalent; assigning Azure roles and configuring Entra objects require their own operator permissions.</p>
        <div className="access-pair access-settings">{schemes.map((item) => <article key={item} aria-label={`${item} configuration`}>
          <h4>{item} settings</h4>
          {accessSettings[item].map((group) => <section key={group.owner}><h5>{group.owner}</h5><ul>{group.steps.map((step) => <li key={step}>{step}</li>)}</ul><Reference id={group.source} /></section>)}
          <CodeBlock label={`${item} scheme entry (JSON)`} code={accessSchemeEntries[item]} />
        </article>)}</div>
        <p className="access-warning"><strong>Entries, not complete PATCH bodies.</strong> Updating <code>authorization_schemes</code> replaces the entire array. Read the current agent, preserve every required scheme and restriction, merge deliberately, then read back. Keep Foundry access for development clients, routines, and integrations that require it. Teams/M365 channel authorization is separate.</p>
        <details className="access-details"><summary>AgentBlueprint validation rules: omitted/null versus empty</summary>
          <p>Each rule accepts up to ten entries. This example restricts the caller app and retains the backing blueprint’s default audience and tenant.</p>
          <div className="access-rules">{endpointRules.map((rule) => <section key={rule.name}><h5><code>{rule.name}</code></h5><p>{rule.purpose}</p><p><strong>Omitted/null:</strong> {rule.omitted}<br /><strong>Empty []:</strong> {rule.empty}</p></section>)}</div>
          <Reference id="configure" />
        </details>
      </>}
      {view === 'Python' && <>
        <p className="access-note"><strong>Delegated local browser callers.</strong> Set <code>TENANT_ID</code>, <code>CLIENT_APP_ID</code>, and the identical <code>AGENT_OPENAI_BASE_URL</code> for both examples. For blueprint access, also set <code>AGENT_BLUEPRINT_SCOPE</code>, normally <code>api://&lt;blueprint-client-id&gt;/access_agent</code>. Use the actual configured URI and scope.</p>
        <p>The client registration must match <code>http://localhost</code>. A remote/headless host needs a separately configured supported flow. Packages: <code>openai&gt;=1.106.0</code> and <code>azure-identity</code>; Learn’s examples use <code>openai 2.46.0</code> and <code>azure-identity 1.25.3</code>.</p>
        <div className="access-pair">{schemes.map((item) => <article key={item} aria-label={`${item} delegated Python example`}><h4>{item} / user caller</h4><CodeBlock label={`${item} delegated Python`} code={accessPythonExamples[item]} /></article>)}</div>
        <p className="access-note"><strong>Refreshable bearer tokens, not API keys.</strong> <code>api_key=token_provider</code> supplies an Entra token provider. Never print or persist the token. Use the agent’s OpenAI-compatible base URL, not a model endpoint or the complete <code>/responses</code> URL. These snippets make real requests only if you run them yourself; the presentation never executes them.</p>
        <p>Endpoint authorization does not complete Work IQ consent. The architect sample requires a resolved user and current call ID; handle tool consent and tool errors separately. Its Azure CLI explicit-scope wrapper is sample-specific, not required by every Python credential.</p>
        <Reference id="configure" />{' · '}<Reference id="invokeCode" />
        <details className="access-details"><summary>Read-only operator inspection / management access</summary>
          <p>This separate snippet requires <code>azure-ai-projects&gt;=2.6.1,&lt;3</code> (the architect sample’s range), <code>PROJECT_ENDPOINT</code>, and <code>AGENT_NAME</code>. Version 2.6.1 requires <code>openai&gt;=3.0.0</code>: use a separate environment or let the resolver choose compatible SDK versions, rather than pinning Learn’s OpenAI 2.x example. It uses a Foundry token and agent read permission, even if runtime accepts only blueprint tokens. It performs no updates. Do not put this management lookup in a runtime-only caller.</p>
          <CodeBlock label="Operator inspection Python" code={inspectEndpointExample} />
          <Reference id="deployCode" />
        </details>
      </>}
    </div>
    <details className="access-details access-advanced"><summary>App-only endpoint access / advanced, not user delegation</summary>
      <p>Use a certificate or federated credential instead of an interactive user. Register the public certificate on the calling app’s Entra registration. These certificate examples require <code>CLIENT_CERTIFICATE_PATH</code> pointing to a PEM/PKCS12 file containing its RSA private key; protect that file outside source control. The caller app ID still differs from the blueprint ID.</p>
      <div className="access-pair">{schemes.map((item) => <article key={item} aria-label={`${item} app-only access`}><h4>{item} / workload caller</h4>
        <p>{item === 'AzureRbac' ? 'Request the Foundry .default scope and assign the workload’s service principal the endpoint interaction role.' : 'Set AGENT_BLUEPRINT_RESOURCE to the actual resource URI (normally api://<blueprint-client-id>). Request its /.default scope. Configure a nonempty allowed_clients containing the caller app ID; no app role is required by the currently documented endpoint allowlist mechanism.'}</p>
        <CodeBlock label={`${item} workload Python`} code={workloadPythonExamples[item]} />
      </article>)}</div>
      <p className="access-warning"><strong>Not a Work IQ workaround.</strong> An app-only token supplies no signed-in user. This architect sample can reject the turn before responding, even if endpoint authorization passes. Asking not to use tools does not create user context. Use an agent designed for app-only requests; downstream delegation is a separate architecture.</p>
      <Reference id="configure" />{' · '}<Reference id="delegation" />
    </details>
    <div className="access-footer"><strong>A365 stays independent.</strong> Keep the explicit runtime-agent <code>Agent365.Observability.OtelWrite</code> grant for this Foundry walkthrough. Neither caller scheme replaces telemetry setup. <Reference id="grant" /></div>
  </section>;
}
