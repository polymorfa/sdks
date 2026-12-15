<?php

declare(strict_types=1);

namespace Polymorfa;

use GuzzleHttp\ClientInterface;
use Polymorfa\Resources\Events;
use Polymorfa\Resources\Projects;
use Polymorfa\Resources\PlatformConnections;
use Polymorfa\Resources\PlatformWebhooks;

final readonly class Client
{
    private HttpTransport $transport;
    public PlatformConnections $connections;
    public Projects $projects;
    public Events $events;
    public Resources\PlatformBanSafe $banSafe;
    public Resources\Voice $voice;
    public Resources\CallRecords $calls;
    public Resources\CallRetention $callRetention;
    public Resources\CallPolicy $callPolicy;
    public Resources\CallOptOuts $callOptOuts;
    public Resources\AnalyticsResource $analytics;
    public Resources\Audiences $audiences;
    public Resources\AudienceProfiles $audienceProfiles;
    public Resources\Campaigns $campaigns;
    public Resources\AudienceSegments $audienceSegments;
    public Resources\RequestLogs $requestLogs;
    public Resources\Operations $operations;
    public Resources\WebhookDeliveries $webhookDeliveries;
    public PlatformWebhooks $webhooks;
    public RawClient $raw;
    public Resources\PlatformMedia $media;
    public Resources\QuickLinkSettings $quickLinkSettings;
    public Resources\ConnectionConfiguration $connectionConfiguration;
    public Resources\SipTrunks $sipTrunks;
    public Resources\Customers $customers;
    public Resources\Usage $usage;
    public Resources\Billing $billing;
    public Resources\AuditLogs $auditLogs;
    public Resources\ConnectionBans $connectionBans;
    public Resources\SecurityIncidents $securityIncidents;
    public Resources\OptOuts $optOuts;
    public Resources\Teams $teams;
    public Resources\Members $members;
    public Resources\FeatureTerms $featureTerms;
    public Resources\DataRights $data;
    /**
     * @param 'eu'|'br' $region Region of the Connections this client works with.
     * @param ?string $baseUrl Sends every request to one origin, such as a local server or a proxy.
     * @param ?string $platformBaseUrl Replaces the Platform API origin.
     * @param ?string $messagingBaseUrl Replaces the Messaging API origin.
     */
    public function __construct(
        private Credential $credential,
        string $region = 'eu',
        ?string $baseUrl = null,
        ?string $platformBaseUrl = null,
        ?string $messagingBaseUrl = null,
        string $apiVersion = HttpTransport::API_VERSION,
        float $timeout = 30,
        int $maxNetworkRetries = 2,
        ?string $proxy = null,
        ?ClientInterface $http = null
    ) {
        if ($credential->kind !== 'team_api_key') {
            throw new ConfigurationException('credential');
        }
        $this->transport = new HttpTransport($credential, $region, $baseUrl, $platformBaseUrl, $messagingBaseUrl, $apiVersion, $timeout, $maxNetworkRetries, $proxy, $http);
        $this->media = new Resources\PlatformMedia($this->transport);
        $this->banSafe = new Resources\PlatformBanSafe($this->transport);
        $this->voice = new Resources\Voice($this->transport);
        $this->calls = new Resources\CallRecords($this->transport);
        $this->callRetention = new Resources\CallRetention($this->transport);
        $this->callPolicy = new Resources\CallPolicy($this->transport);
        $this->callOptOuts = new Resources\CallOptOuts($this->transport);
        $this->analytics = new Resources\AnalyticsResource($this->transport);
        $this->audiences = new Resources\Audiences($this->transport);
        $this->audienceProfiles = new Resources\AudienceProfiles($this->transport);
        $this->campaigns = new Resources\Campaigns($this->transport);
        $this->audienceSegments = new Resources\AudienceSegments($this->transport);
        $this->requestLogs = new Resources\RequestLogs($this->transport);
        $this->quickLinkSettings = new Resources\QuickLinkSettings($this->transport);
        $this->connectionConfiguration = new Resources\ConnectionConfiguration($this->transport);
        $this->sipTrunks = new Resources\SipTrunks($this->transport);
        $this->customers = new Resources\Customers($this->transport);
        $this->usage = new Resources\Usage($this->transport);
        $this->billing = new Resources\Billing($this->transport);
        $this->auditLogs = new Resources\AuditLogs($this->transport);
        $this->connectionBans = new Resources\ConnectionBans($this->transport);
        $this->securityIncidents = new Resources\SecurityIncidents($this->transport);
        $this->optOuts = new Resources\OptOuts($this->transport);
        $this->teams = new Resources\Teams($this->transport);
        $this->members = new Resources\Members($this->transport);
        $this->featureTerms = new Resources\FeatureTerms($this->transport);
        $this->data = new Resources\DataRights($this->transport);
        $this->connections = new PlatformConnections($this->transport);
        $this->projects = new Projects($this->transport);
        $this->events = new Events($this->transport, '/platform');
        $this->operations = new Resources\Operations($this->transport, '/platform');
        $this->webhookDeliveries = new Resources\WebhookDeliveries($this->transport, '/platform');
        $this->webhooks = new PlatformWebhooks($this->transport, '/platform');
        $this->raw = new RawClient($this->transport);
    }
    public function project(string $projectId): ProjectClient
    {
        return new ProjectClient($this->credential, $projectId, transport: $this->transport);
    }
}
