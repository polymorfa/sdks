<?php

declare(strict_types=1);

namespace Polymorfa;

use GuzzleHttp\ClientInterface;
use Polymorfa\Resources\{BanSafe, Channels, QuickReplies, Users, Business, ClientTokens, Groups, Chats, Contacts, Identities, Labels, Profile, Privacy, Presence, Media, Messages, QuickLinks, Connections, Voip, Webhooks};

final readonly class MessagingClient
{
    public Resources\Passkeys $passkeys;
    public BanSafe $banSafe;
    public Resources\Calls $calls;
    public Resources\MessagingCampaigns $campaigns;
    public Resources\Templates $templates;
    public Resources\CloudTemplates $cloudTemplates;
    public Resources\CloudCatalogs $cloudCatalogs;
    public Resources\CloudMarketing $cloudMarketing;
    public Resources\FlowEncryption $flowEncryption;
    public Resources\HybridLink $hybridLink;
    public Resources\ObservationPolicies $observationPolicies;
    public Resources\CloudOnboarding $cloudOnboarding;
    public Resources\Testing $testing;
    public Resources\OfficialGroups $officialGroups;
    public Resources\Catalogs $catalogs;
    public Channels $channels;
    public QuickReplies $quickReplies;
    public Resources\Stickers $stickers;
    public Users $users;
    public Business $business;
    public ClientTokens $clientTokens;
    public Groups $groups;
    public Contacts $contacts;
    public Identities $identities;
    public Labels $labels;
    public Profile $profile;
    public Privacy $privacy;
    public Presence $presence;
    public Messages $messages;
    public Connections $connections;
    public QuickLinks $quickLinks;
    public Webhooks $webhooks;
    public Chats $chats;
    public Media $media;
    public Voip $voip;
    public Resources\WhatsAppMedia $whatsappMedia;
    public Resources\HistorySync $historySync;
    public RawClient $raw;

    /**
     * @param 'eu'|'br' $region Region of the Connections this client works with.
     * @param ?string $baseUrl Sends every request to one origin, such as a local server or a proxy.
     * @param ?string $platformBaseUrl Replaces the Platform API origin.
     * @param ?string $messagingBaseUrl Replaces the Messaging API origin.
     */
    public function __construct(
        Credential $credential,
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
        $transport = new HttpTransport($credential, $region, $baseUrl, $platformBaseUrl, $messagingBaseUrl, $apiVersion, $timeout, $maxNetworkRetries, $proxy, $http);
        $this->passkeys = new Resources\Passkeys($transport);
        $this->banSafe = new BanSafe($transport);
        $this->calls = new Resources\Calls($transport);
        $this->campaigns = new Resources\MessagingCampaigns($transport);
        $this->templates = new Resources\Templates($transport);
        $this->cloudTemplates = new Resources\CloudTemplates($transport);
        $this->cloudCatalogs = new Resources\CloudCatalogs($transport);
        $this->cloudMarketing = new Resources\CloudMarketing($transport);
        $this->flowEncryption = new Resources\FlowEncryption($transport);
        $this->hybridLink = new Resources\HybridLink($transport);
        $this->observationPolicies = new Resources\ObservationPolicies($transport);
        $this->cloudOnboarding = new Resources\CloudOnboarding($transport);
        $this->testing = new Resources\Testing($transport);
        $this->officialGroups = new Resources\OfficialGroups($transport);
        $this->catalogs = new Resources\Catalogs($transport);
        $this->channels = new Channels($transport);
        $this->quickReplies = new QuickReplies($transport);
        $this->stickers = new Resources\Stickers($transport);
        $this->users = new Users($transport);
        $this->business = new Business($transport);
        $this->clientTokens = new ClientTokens($transport);
        $this->groups = new Groups($transport);
        $this->contacts = new Contacts($transport);
        $this->identities = new Identities($transport);
        $this->labels = new Labels($transport);
        $this->profile = new Profile($transport);
        $this->privacy = new Privacy($transport);
        $this->presence = new Presence($transport);
        $this->messages = new Messages($transport);
        $this->connections = new Connections($transport);
        $this->quickLinks = new QuickLinks($transport);
        $this->webhooks = new Webhooks($transport);
        $this->chats = new Chats($transport);
        $this->media = new Media($transport);
        $this->voip = new Voip($transport);
        $this->whatsappMedia = new Resources\WhatsAppMedia($transport);
        $this->historySync = new Resources\HistorySync($transport);
        $this->raw = new RawClient($transport);
    }
}
