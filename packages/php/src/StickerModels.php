<?php

declare(strict_types=1);

namespace Polymorfa;

/**
 * @phpstan-type Descriptor array{directPath:string,mediaKey:string,fileSha256:string,fileEncSha256:string,mimeType:'image/webp',stickerType?:'static'|'animated',fileLength?:int,width?:int,height?:int}|array{directPath:string,mediaKey:string,fileSha256:string,fileEncSha256:string,mimeType:'application/was',stickerType:'lottie',fileLength?:int,width?:int,height?:int}
 * @phpstan-type Sticker array{fileSha256:string,favorite:bool,lastStickerSentTs?:int,media?:string,descriptor?:Descriptor,stickerType?:'static'|'animated'|'lottie',emojis?:list<string>,accessibilityLabel?:string}
 * @phpstan-type ListParams array{collection?:'recent'|'favorite',limit?:int,cursor?:string}
 * @phpstan-type Page array{success:true,data:list<Sticker>,nextCursor:string|null}
 * @phpstan-type FavoriteInput array{fileSha256:string,favorite:false}|array{fileSha256:string,favorite:true,descriptor:Descriptor}
 * @phpstan-type RemoveInput array{fileSha256:string,lastStickerSentTs:int}
 * @phpstan-type Change array{success:true,data:array{status:'applied'}}
 * @phpstan-type Request array{success:true,data:array{status:'requested',requestId:string}}
 */
final class StickerModels
{
    private function __construct()
    {
    }
}
