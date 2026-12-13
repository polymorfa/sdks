<?php

declare(strict_types=1);

namespace Polymorfa;

use GuzzleHttp\ClientInterface;
use Polymorfa\Resources\Events;
use Polymorfa\Resources\PlatformWebhooks;

final readonly class ProjectClient
{
    public Events $events;
    public Resources\ProjectCampaigns $campaigns;
    public Resources\ProjectSignalCustody $signalCustody;
    public Resources\Flows $flows;
    public Resources\Voice $voice;
    public Resources\CallRecords $calls;
    public Resources\CallRetention $callRetention;
    public Resources\AnalyticsResource $analytics;
    public Resources\RequestLogs $requestLogs;
    public Resources\Operations $operations;
    public Resources\WebhookDeliveries $webhookDeliveries;
    public PlatformWebhooks $webhooks;
    public RawClient $raw;
    public Resources\Functions $functions;
    public Resources\QuickLinkSettings $quickLinkSettings;
    public Resources\ConnectionConfiguration $connectionConfiguration;
    public Resources\SipTrunks $sipTrunks;
    public Resources\Usage $usage;
    public string $projectId;
    /**
     * @param 'eu'|'br' $region Region of the Connections this client works with.
     * @param ?string $baseUrl Sends every request to one origin, such as a local server or a proxy.
     * @param ?string $platformBaseUrl Replaces the Platform API origin.
     * @param ?string $messagingBaseUrl Replaces the Messaging API origin.
     */
    public function __construct(
        Credential $credential,
        string $projectId,
        string $region = 'eu',
        ?string $baseUrl = null,
        ?string $platformBaseUrl = null,
        ?string $messagingBaseUrl = null,
        string $apiVersion = HttpTransport::API_VERSION,
        float $timeout = 30,
        int $maxNetworkRetries = 2,
        ?string $proxy = null,
        ?ClientInterface $http = null,
        ?HttpTransport $transport = null
    ) {
        if ($credential->kind === 'client_token' || trim($projectId) === '') {
            throw new ConfigurationException('projectId');
        }
        $transport ??= new HttpTransport($credential, $region, $baseUrl, $platformBaseUrl, $messagingBaseUrl, $apiVersion, $timeout, $maxNetworkRetries, $proxy, $http);
        $this->projectId = $projectId;
        $this->campaigns = new Resources\ProjectCampaigns($transport, $projectId);
        $this->signalCustody = new Resources\ProjectSignalCustody($transport, $projectId);
        $this->flows = new Resources\Flows($transport, $projectId);
        $this->calls = new Resources\CallRecords($transport, $projectId);
        $this->callRetention = new Resources\CallRetention($transport);
        $this->voice = new Resources\Voice($transport, $projectId, $credential->kind === 'team_api_key');
        $this->analytics = new Resources\AnalyticsResource($transport, $projectId);
        $this->requestLogs = new Resources\RequestLogs($transport, $projectId);
        $prefix = '/platform/projects/' . rawurlencode($projectId);
        $this->functions = new Resources\Functions($transport, $projectId);
        $this->quickLinkSettings = new Resources\QuickLinkSettings($transport, $projectId);
        $this->connectionConfiguration = new Resources\ConnectionConfiguration($transport, $projectId);
        $this->sipTrunks = new Resources\SipTrunks($transport, $projectId, $credential->kind === 'team_api_key');
        $this->usage = new Resources\Usage($transport, $projectId);
        $this->events = new Events($transport, $prefix);
        $this->operations = new Resources\Operations($transport, $prefix);
        $this->webhookDeliveries = new Resources\WebhookDeliveries($transport, $prefix);
        $this->webhooks = new PlatformWebhooks($transport, $prefix);
        $this->raw = new RawClient($transport, $projectId);
    }
    public function project(string $projectId): self
    {
        if ($projectId !== $this->projectId) {
            throw new ConfigurationException('projectId');
        } return $this;
    }
}
