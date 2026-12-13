<?php

declare(strict_types=1);

namespace Polymorfa\Resources;

use Polymorfa\{ApiResponse,RequestOptions,CampaignModels,ExistingContract,ExistingCampaignValidation};

/**
 * @phpstan-import-type PlatformLaunch from CampaignModels
 * @phpstan-import-type PlatformOperation from CampaignModels
 * @phpstan-import-type PlatformStop from CampaignModels
 * @phpstan-import-type PlatformAction from CampaignModels
 * @phpstan-import-type PlatformRecipientParams from CampaignModels
 * @phpstan-import-type PlatformCampaign from CampaignModels
 * @phpstan-import-type PlatformCreate from CampaignModels
 * @phpstan-import-type PlatformUpdate from CampaignModels
 * @phpstan-import-type PlatformAnalytics from CampaignModels
 * @phpstan-import-type Recipient from CampaignModels
 * @phpstan-import-type RecipientInput from CampaignModels
 * @phpstan-import-type Status from CampaignModels
 * @phpstan-import-type AddedRecipients from CampaignModels
 * @phpstan-import-type ConversionInput from CampaignModels
 * @phpstan-import-type Conversion from CampaignModels
 * @phpstan-import-type ConversionReport from CampaignModels
 * @phpstan-import-type ReplyFlow from \Polymorfa\CampaignContractModels
 * @phpstan-import-type PlatformReplyCreate from \Polymorfa\CampaignContractModels
 * @phpstan-import-type PlatformAssignmentInput from \Polymorfa\CampaignContractModels
 * @phpstan-import-type Assignment from \Polymorfa\CampaignContractModels
 * @phpstan-import-type PlatformTestSendInput from \Polymorfa\CampaignContractModels
 * @phpstan-import-type TestSend from \Polymorfa\CampaignContractModels
 * @phpstan-import-type LinkReport from \Polymorfa\CampaignContractModels
 * @phpstan-import-type ProjectParams from \Polymorfa\CampaignContractModels
 * @phpstan-import-type Approval from \Polymorfa\CampaignContractModels
 * @phpstan-import-type Settings from \Polymorfa\CampaignContractModels
 * @phpstan-import-type PlatformExportParams from \Polymorfa\CampaignContractModels
 * @phpstan-import-type FrequencyCapSettings from CampaignModels
 * @phpstan-import-type FrequencyCapInput from CampaignModels
 * @phpstan-import-type PlatformEnrollInput from CampaignModels
 * @phpstan-import-type Enrollment from CampaignModels
 */
final class Campaigns extends Resource
{
    /** @param PlatformTestSendInput $body
     * @return \Polymorfa\ApiResponse<array{data:TestSend}> */
    public function testSend(string $id, array $body, ?\Polymorfa\RequestOptions $options = null): \Polymorfa\ApiResponse
    {
        \Polymorfa\CampaignContractValidation::uuid($id, 'id');
        \Polymorfa\CampaignContractValidation::testSend($body, true);
        /** @var \Polymorfa\ApiResponse<array{data:TestSend}> */
        return \Polymorfa\CampaignContract::request($this->transport, 'POST', $this->path($id).'/test-send', [], \Polymorfa\CampaignContract::body($body), $options, 'testSend', false, true, false);
    }

    /** @param PlatformReplyCreate $body
     * @return \Polymorfa\ApiResponse<array{data:ReplyFlow}> */
    public function createReplyFlow(array $body, ?\Polymorfa\RequestOptions $options = null): \Polymorfa\ApiResponse
    {
        \Polymorfa\CampaignContractValidation::replyCreate($body, true);
        /** @var \Polymorfa\ApiResponse<array{data:ReplyFlow}> */
        return \Polymorfa\CampaignContract::request($this->transport, 'POST', '/platform/campaign-reply-flows', [], \Polymorfa\CampaignContract::body($body), $options, 'replyFlow', false, false, false);
    }

    /** @param ProjectParams $params
     * @return \Polymorfa\ApiResponse<array{data:ReplyFlow}> */
    public function getReplyFlow(string $id, array $params, ?\Polymorfa\RequestOptions $options = null): \Polymorfa\ApiResponse
    {
        \Polymorfa\CampaignContractValidation::uuid($id, 'id');
        \Polymorfa\CampaignContractValidation::selection($params);
        /** @var \Polymorfa\ApiResponse<array{data:ReplyFlow}> */
        return \Polymorfa\CampaignContract::request($this->transport, 'GET', '/platform/campaign-reply-flows/'.self::segment($id), $params, null, $options, 'replyFlow', false, false, false);
    }

    /** @param PlatformAssignmentInput $body
     * @return \Polymorfa\ApiResponse<array{data:Assignment}> */
    public function setReplyFlow(string $id, array $body, ?\Polymorfa\RequestOptions $options = null): \Polymorfa\ApiResponse
    {
        \Polymorfa\CampaignContractValidation::uuid($id, 'id');
        \Polymorfa\CampaignContractValidation::assignment($body, true);
        /** @var \Polymorfa\ApiResponse<array{data:Assignment}> */
        return \Polymorfa\CampaignContract::request($this->transport, 'PUT', $this->path($id).'/reply-flow', [], \Polymorfa\CampaignContract::body($body), $options, 'assignment', false, false, false);
    }

    /** @param ProjectParams $params
     * @return \Polymorfa\ApiResponse<array{data:list<LinkReport>}> */
    public function links(string $id, array $params, ?\Polymorfa\RequestOptions $options = null): \Polymorfa\ApiResponse
    {
        \Polymorfa\CampaignContractValidation::uuid($id, 'id');
        \Polymorfa\CampaignContractValidation::selection($params);
        /** @var \Polymorfa\ApiResponse<array{data:list<LinkReport>}> */
        return \Polymorfa\CampaignContract::request($this->transport, 'GET', $this->path($id).'/links', $params, null, $options, 'links', false, false, false);
    }

    /** @param ProjectParams $params
     * @return \Polymorfa\ApiResponse<array{data:list<Approval>}> */
    public function listLaunchApprovals(string $id, array $params, ?\Polymorfa\RequestOptions $options = null): \Polymorfa\ApiResponse
    {
        \Polymorfa\CampaignContractValidation::uuid($id, 'id');
        \Polymorfa\CampaignContractValidation::selection($params);
        /** @var \Polymorfa\ApiResponse<array{data:list<Approval>}> */
        return \Polymorfa\CampaignContract::request($this->transport, 'GET', $this->path($id).'/approvals', $params, null, $options, 'approvals', false, false, false);
    }

    /**
     * @return \Polymorfa\ApiResponse<array{data:Settings}> */
    public function getSettings(?\Polymorfa\RequestOptions $options = null): \Polymorfa\ApiResponse
    {
        /** @var \Polymorfa\ApiResponse<array{data:Settings}> */
        return \Polymorfa\CampaignContract::request($this->transport, 'GET', '/platform/campaign-settings', [], null, $options, 'settings', false, false, true);
    }

    /** @param PlatformExportParams $params
     * @return \Polymorfa\ApiResponse<\Polymorfa\CampaignRecipientExportPage> */
    public function exportRecipients(string $id, array $params, ?\Polymorfa\RequestOptions $options = null): \Polymorfa\ApiResponse
    {
        \Polymorfa\CampaignContractValidation::uuid($id, 'campaignId');
        \Polymorfa\CampaignContractValidation::export($params, true);
        return \Polymorfa\CampaignContract::export($this->transport, $this->path($id).'/recipients/export', $params, $options);
    }


    /** Team cap. Team key with campaigns:read.
     * @return ApiResponse<array{data:FrequencyCapSettings}> */
    public function getFrequencyCap(?RequestOptions $options = null): ApiResponse
    { /** @var ApiResponse<array{data:FrequencyCapSettings}> */ return ExistingContract::request($this->transport, 'GET', '/platform/campaign-settings/frequency-cap', options:$options, model:'frequencyCap');
    }
    /** Replaces both limits with the last read revision. A stale revision raises
     * ConflictException; read again and reconcile. Limits require beta access.
     * Sent once: reconcile a lost response with a fresh read.
     * @param FrequencyCapInput $body
     * @return ApiResponse<array{data:FrequencyCapSettings}> */
    public function updateFrequencyCap(array $body, ?RequestOptions $options = null): ApiResponse
    { /** @var ApiResponse<array{data:FrequencyCapSettings}> */ return ExistingContract::request($this->transport, 'PUT', '/platform/campaign-settings/frequency-cap', $body, options:($options ?? new RequestOptions())->withoutRetries(), model:'frequencyCap');
    }
    /** Adds a contact to a running or paused continuous drip. Sent once: per-phone
     * server idempotency does not make an ambiguous retry safe.
     * @param PlatformEnrollInput $body
     * @return ApiResponse<array{data:Enrollment}> */
    public function enroll(string $id, array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var array<string,mixed> $untyped Callers can pass arrays outside the declared shape. */
        $untyped = $body;
        \Polymorfa\CampaignContractValidation::uuid($untyped['projectId'] ?? null, 'projectId');
        /** @var ApiResponse<array{data:Enrollment}> */ return ExistingContract::request($this->transport, 'POST', $this->path($id).'/enrollments', $body, options:($options ?? new RequestOptions())->withoutRetries(), model:'enrollment');
    }

    /** @param array{projectId:string,projectSlug?:string} $params
     * @return ApiResponse<array{data:list<PlatformCampaign>}> */
    public function list(array $params, ?RequestOptions $options = null): ApiResponse
    { /** @var ApiResponse<array{data:list<PlatformCampaign>}> */ return ExistingContract::request($this->transport, 'GET', '/platform/campaigns', query:$params, options:$options, model:'campaigns');
    }
    /** @param PlatformCreate $body
     * @return ApiResponse<array{data:PlatformCampaign}> */
    public function create(array $body, ?RequestOptions $options = null): ApiResponse
    {
        ExistingCampaignValidation::input($body, true);
        $options ??= new RequestOptions();
        $one = new RequestOptions($options->timeout, 0, $options->apiVersion, null, $options->headers, $options->cancellation);
        /** @var ApiResponse<array{data:PlatformCampaign}> */ return ExistingContract::request($this->transport, 'POST', '/platform/campaigns', $body, options:$one, model:'campaign');
    }
    /** @param array{projectId:string} $params
     * @return ApiResponse<array{data:PlatformCampaign|null}> */
    public function retrieve(string $id, array $params, ?RequestOptions $options = null): ApiResponse
    { /** @var ApiResponse<array{data:PlatformCampaign|null}> */ return ExistingContract::request($this->transport, 'GET', $this->path($id), query:$params, options:$options, model:'nullableCampaign');
    }
    /** @param PlatformUpdate|null $body
     * @param array{projectId:string} $params
     * @return ApiResponse<array{data:PlatformCampaign}> */
    public function update(string $id, ?array $body, array $params, ?RequestOptions $options = null): ApiResponse
    {
        if ($body !== null) {
            ExistingCampaignValidation::input($body, true, true);
        } /** @var ApiResponse<array{data:PlatformCampaign}> */ return ExistingContract::request($this->transport, 'PATCH', $this->path($id), $body === [] ? new \stdClass() : $body, query:$params, options:$options, model:'campaign');
    }
    /** @param array{projectId:string} $params
     * @return ApiResponse<array{data:array{removed:bool}}> */
    public function delete(string $id, array $params, ?RequestOptions $options = null): ApiResponse
    { /** @var ApiResponse<array{data:array{removed:bool}}> */ return $this->request('DELETE', $this->path($id), query:$params, options:$options);
    }
    /** @param PlatformLaunch $body
     * @return ApiResponse<array{data:PlatformOperation}> */
    public function launch(string $id, array $body, ?RequestOptions $options = null): ApiResponse
    {
        ExistingCampaignValidation::launch($body, true);
        /** @var ApiResponse<array{data:PlatformOperation}> */
        return ExistingContract::request($this->transport, 'POST', $this->path($id).'/launch', $body, options:self::keyed($options), model:'platformOperation');
    }
    /** @param array{projectId:string,scheduledAt:int|float|null} $body
     * @return ApiResponse<array{data:PlatformOperation}> */
    public function reschedule(string $id, array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{data:PlatformOperation}> */
        return $this->action($id, 'reschedule', $body, self::keyed($options));
    }
    /** @param PlatformAction $body
     * @return ApiResponse<array{data:PlatformOperation}> */
    public function pause(string $id, array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{data:PlatformOperation}> */
        return $this->action($id, 'pause', $body, self::keyed($options));
    }
    /** @param PlatformAction $body
     * @return ApiResponse<array{data:PlatformOperation}> */
    public function resume(string $id, array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{data:PlatformOperation}> */
        return $this->action($id, 'resume', $body, self::keyed($options));
    }
    /** @param PlatformAction $body
     * @return ApiResponse<array{data:PlatformStop}> */
    public function stop(string $id, array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{data:PlatformStop}> */
        return $this->action($id, 'stop', $body, self::keyed($options));
    }
    /** @param PlatformAction $body
     * @return ApiResponse<array{data:array<string,mixed>}> */
    public function archive(string $id, array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{data:array<string,mixed>}> */
        return $this->action($id, 'archive', $body, $options);
    }
    /** @param PlatformAction $body
     * @return ApiResponse<array{data:PlatformCampaign}> */
    public function duplicate(string $id, array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{data:PlatformCampaign}> */
        return $this->action($id, 'duplicate', $body, $options);
    }
    /** @param PlatformAction $body
     * @return ApiResponse<array{data:array<string,mixed>}> */
    public function requeue(string $id, array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{data:array<string,mixed>}> */
        return $this->action($id, 'requeue', $body, $options);
    }
    /** @param array{projectId:string} $params
     * @return ApiResponse<array{data:PlatformAnalytics}> */
    public function analytics(string $id, array $params, ?RequestOptions $options = null): ApiResponse
    { /** @var ApiResponse<array{data:PlatformAnalytics}> */ return ExistingContract::request($this->transport, 'GET', $this->path($id).'/analytics', query:$params, options:$options, model:'campaignAnalytics');
    }
    /** @param array{projectId:string} $params
     * @return ApiResponse<array{data:array<string,mixed>}> */
    public function events(string $id, array $params, ?RequestOptions $options = null): ApiResponse
    { /** @var ApiResponse<array{data:array<string,mixed>}> */ return $this->request('GET', $this->path($id).'/events', query:$params, options:$options);
    }
    /** @param PlatformRecipientParams $params
     * @return ApiResponse<array{data:list<Recipient>,page:array{nextCursor:?string,hasMore:bool}}> */
    public function recipients(string $id, array $params, ?RequestOptions $options = null): ApiResponse
    {
        ExistingCampaignValidation::recipients($params, true);
        /** @var ApiResponse<array{data:list<Recipient>,page:array{nextCursor:?string,hasMore:bool}}> */ return ExistingContract::request($this->transport, 'GET', $this->path($id).'/recipients', query:$params, options:$options, model:'platformRecipients');
    }
    /** @param array{projectId:string,recipients:list<RecipientInput>} $body
     * @return ApiResponse<array{data:AddedRecipients}> */
    public function addRecipients(string $id, array $body, ?RequestOptions $options = null): ApiResponse
    { /** @var ApiResponse<array{data:AddedRecipients}> */ return ExistingContract::request($this->transport, 'POST', $this->path($id).'/recipients', $body, options:($options ?? new RequestOptions())->withoutAutomaticRetry(), model:'addedRecipients');
    }
    /** @param ConversionInput $body
     * @return ApiResponse<array{data:Conversion}> */
    public function recordConversion(string $id, array $body, ?RequestOptions $options = null): ApiResponse
    { /** @var ApiResponse<array{data:Conversion}> */ return $this->request('POST', $this->path($id).'/conversions', $body, options:$options);
    }
    /** @param array{projectId:string} $params
     * @return ApiResponse<array{data:ConversionReport}> */
    public function conversions(string $id, array $params, ?RequestOptions $options = null): ApiResponse
    { /** @var ApiResponse<array{data:ConversionReport}> */ return $this->request('GET', $this->path($id).'/conversions', query:$params, options:$options);
    }
    /** @param array<string,mixed> $body
     * @return ApiResponse<array<string,mixed>> */
    private function action(string $id, string $action, array $body, ?RequestOptions $options): ApiResponse
    {
        $projectId = $body['projectId'] ?? null;
        if (!is_string($projectId) || trim($projectId) === '') {
            throw new \Polymorfa\ConfigurationException('projectId');
        }
        return $this->request('POST', $this->path($id).'/'.$action, $body, options:$options);
    }
    private function path(string $id): string
    {
        return '/platform/campaigns/'.self::segment($id);
    }
}
