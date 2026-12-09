targetScope = 'resourceGroup'

@description('Name of the existing Foundry account.')
param foundryAccountName string

@description('Name of the existing Foundry project.')
param foundryProjectName string

@description('Name of the new Work IQ connection. Use a name distinct from existing connections.')
@minLength(3)
@maxLength(33)
param connectionName string = 'WorkIQAgentOBO'

resource project 'Microsoft.CognitiveServices/accounts/projects@2025-06-01' existing = {
  name: '${foundryAccountName}/${foundryProjectName}'
}

resource workiq 'Microsoft.CognitiveServices/accounts/projects/connections@2025-04-01-preview' = {
  parent: project
  name: connectionName
  // The published Bicep type schema does not yet include the preview auth type.
  properties: any({
    category: 'RemoteTool'
    target: 'https://workiq.svc.cloud.microsoft/mcp'
    authType: 'AgentOnBehalfOfUser'
    scopes: [
      'api://workiq.svc.cloud.microsoft/WorkIQAgent.Ask'
    ]
    metadata: {
      type: 'generic_mcp'
    }
  })
}

output connectionResourceId string = workiq.id
