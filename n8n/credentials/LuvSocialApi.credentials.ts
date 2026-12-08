import type {
  IAuthenticateGeneric,
  ICredentialTestRequest,
  ICredentialType,
  INodeProperties,
} from 'n8n-workflow';

export class LuvSocialApi implements ICredentialType {
  name = 'luvSocialApi';
  displayName = 'Luv Social API';
  documentationUrl = 'https://github.com/xtayzy/luv-social-connectors/tree/main/n8n#credentials';
  icon = { light: 'file:luv-social.svg', dark: 'file:luv-social.dark.svg' } as const;

  properties: INodeProperties[] = [
    {
      displayName: 'API Key',
      name: 'apiKey',
      type: 'string',
      typeOptions: { password: true },
      default: '',
      required: true,
      description:
        'Create it in luv-social: Agents and API → Create key. For the trigger, also tick "Subscribe to webhooks". Shown once.',
    },
    {
      displayName: 'Workspace ID',
      name: 'workspaceId',
      type: 'string',
      default: '',
      required: true,
      placeholder: '01a188be-2ed2-7637-8870-ea3d5309cbe3',
      description: 'The UUID of the workspace the key belongs to (not its short name)',
    },
    {
      displayName: 'Server URL',
      name: 'baseUrl',
      type: 'string',
      default: 'https://app.luv-social.com',
      description: 'Change it only for a self-hosted luv-social',
    },
  ];

  authenticate: IAuthenticateGeneric = {
    type: 'generic',
    properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
  };

  test: ICredentialTestRequest = {
    request: {
      baseURL: '={{$credentials.baseUrl}}/api/v1',
      url: '=/workspaces/{{$credentials.workspaceId}}/channels',
    },
  };
}
