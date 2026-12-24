"""Message content variants."""

from typing import Literal

from typing_extensions import NotRequired, TypedDict

from .direct_media import MediaSendDescriptor
from .transport import Json


class ConversationFields(TypedDict, total=False):
    """``username`` beside another selector is informational."""

    username: str
    usernameKey: str


class ById(ConversationFields):
    id: str
    phoneNumber: NotRequired[str]
    bsuid: NotRequired[str]


class ByPhone(ConversationFields):
    phoneNumber: str
    id: NotRequired[str]
    bsuid: NotRequired[str]


class ByBusinessId(ConversationFields):
    bsuid: str
    id: NotRequired[str]
    phoneNumber: NotRequired[str]


class ByUsername(TypedDict):
    """Selects the person who has ``username`` now, on Linked Devices Connections.

    A username can change owner, so store the ``id`` from the response.
    ``usernameKey`` is 4 digits, or 6 uppercase letters and digits.
    """

    username: str
    usernameKey: NotRequired[str]


ConversationReference = ById | ByPhone | ByBusinessId | ByUsername


class QuotedMessage(TypedDict):
    id: str
    type: NotRequired[str]
    text: NotRequired[str]


class UrlMedia(TypedDict):
    url: str
    mimeType: NotRequired[str]
    caption: NotRequired[str]


class Base64Media(TypedDict):
    base64: str
    mimeType: NotRequired[str]
    caption: NotRequired[str]


class UrlImage(UrlMedia):
    quality: NotRequired[Literal["standard", "hd"]]


class Base64Image(Base64Media):
    quality: NotRequired[Literal["standard", "hd"]]


class UrlVideo(UrlMedia):
    thumbnail: NotRequired[str]


class Base64Video(Base64Media):
    thumbnail: NotRequired[str]


class UrlFile(UrlMedia):
    filename: NotRequired[str]
    thumbnail: NotRequired[str]


class Base64File(Base64Media):
    filename: NotRequired[str]
    thumbnail: NotRequired[str]


class UrlVoice(UrlMedia):
    ptt: NotRequired[bool]


class Base64Voice(Base64Media):
    ptt: NotRequired[bool]


class DescriptorMedia(TypedDict):
    descriptor: MediaSendDescriptor
    caption: NotRequired[str]


class DescriptorImage(DescriptorMedia):
    quality: NotRequired[Literal["standard", "hd"]]


class DescriptorFile(DescriptorMedia):
    filename: NotRequired[str]


class DescriptorVoice(TypedDict):
    descriptor: MediaSendDescriptor
    ptt: NotRequired[bool]


class StickerDetails(TypedDict):
    emojis: NotRequired[list[str]]
    accessibilityLabel: NotRequired[str]


class UrlSticker(StickerDetails):
    url: str


class Base64Sticker(StickerDetails):
    base64: str


class DescriptorSticker(StickerDetails):
    descriptor: MediaSendDescriptor


class UrlStickerPackItem(UrlSticker):
    fileName: NotRequired[str]


class Base64StickerPackItem(Base64Sticker):
    fileName: NotRequired[str]


class UploadedStickerPackItem(StickerDetails):
    fileName: str
    stickerType: Literal["static", "animated", "lottie"]


class UrlStickerPackIcon(TypedDict):
    url: str


class Base64StickerPackIcon(TypedDict):
    base64: str


class StickerPackDetails(TypedDict):
    id: str
    name: str
    publisher: str
    description: NotRequired[str]
    caption: NotRequired[str]


class ImageStickerPack(StickerPackDetails):
    """A pack Polymorfa builds from image URLs or bytes."""

    items: list[UrlStickerPackItem | Base64StickerPackItem]
    trayIcon: NotRequired[UrlStickerPackIcon | Base64StickerPackIcon]


class UploadedStickerPack(StickerPackDetails):
    """A pack archive you encrypted and uploaded yourself."""

    items: list[UploadedStickerPackItem]
    descriptor: MediaSendDescriptor
    trayIconFileName: NotRequired[str]
    thumbnailDescriptor: NotRequired[MediaSendDescriptor]


class ForwardedStickerPack(TypedDict):
    """A received pack, sent on with its media reference."""

    forwardMedia: str


class ProductUrlMedia(TypedDict):
    url: str
    mimeType: NotRequired[str]


class ProductBase64Media(TypedDict):
    base64: str
    mimeType: NotRequired[str]


class Product(TypedDict):
    businessOwnerId: str
    id: str
    title: str
    description: NotRequired[str]
    currencyCode: str
    priceAmount1000: float
    salePriceAmount1000: NotRequired[float]
    retailerId: NotRequired[str]
    url: NotRequired[str]
    imageCount: NotRequired[int]
    image: NotRequired[ProductUrlMedia | ProductBase64Media]
    body: NotRequired[str]
    footer: NotRequired[str]


class ProductSection(TypedDict):
    title: NotRequired[str]
    productIds: list[str]


class ProductList(TypedDict):
    businessOwnerId: str
    title: str
    description: NotRequired[str]
    buttonText: str
    footer: NotRequired[str]
    sections: list[ProductSection]


class Order(TypedDict):
    id: str
    thumbnailBase64: NotRequired[str]
    itemCount: int
    status: Literal["inquiry", "accepted", "declined"]
    message: NotRequired[str]
    title: NotRequired[str]
    sellerId: str
    token: NotRequired[str]
    totalAmount1000: float
    totalCurrencyCode: str
    catalogType: NotRequired[str]


class ListRow(TypedDict):
    id: str
    title: str
    description: NotRequired[str]


class ListSection(TypedDict):
    title: NotRequired[str]
    rows: list[ListRow]


class InteractiveList(TypedDict):
    title: str
    description: NotRequired[str]
    buttonText: str
    footer: NotRequired[str]
    sections: list[ListSection]


class UrlButton(TypedDict):
    type: Literal["url"]
    text: str
    url: str


class CallButton(TypedDict):
    type: Literal["call"]
    text: str
    phoneNumber: str


class ReplyButton(TypedDict):
    type: Literal["reply"]
    text: str
    id: str


class CopyButton(TypedDict):
    type: Literal["copy"]
    text: str
    copyCode: str


class CatalogButton(TypedDict):
    type: Literal["catalog"]
    text: str
    businessPhoneNumber: str
    catalogProductId: NotRequired[str]


Button = UrlButton | CallButton | ReplyButton | CopyButton | CatalogButton


class InteractiveUrlMedia(TypedDict):
    url: str
    mimeType: NotRequired[str]


class InteractiveBase64Media(TypedDict):
    base64: str
    mimeType: NotRequired[str]


InteractiveMediaSource = InteractiveUrlMedia | InteractiveBase64Media


class UrlImageButtonHeader(InteractiveUrlMedia):
    type: Literal["image"]


class UrlVideoButtonHeader(InteractiveUrlMedia):
    type: Literal["video"]
    thumbnail: NotRequired[str]


class UrlDocumentButtonHeader(InteractiveUrlMedia):
    type: Literal["document"]
    filename: NotRequired[str]


class Base64ImageButtonHeader(InteractiveBase64Media):
    type: Literal["image"]


class Base64VideoButtonHeader(InteractiveBase64Media):
    type: Literal["video"]
    thumbnail: NotRequired[str]


class Base64DocumentButtonHeader(InteractiveBase64Media):
    type: Literal["document"]
    filename: NotRequired[str]


ButtonsMedia = (
    UrlImageButtonHeader
    | UrlVideoButtonHeader
    | UrlDocumentButtonHeader
    | Base64ImageButtonHeader
    | Base64VideoButtonHeader
    | Base64DocumentButtonHeader
)


class ButtonBody(TypedDict):
    body: str
    footer: NotRequired[str]
    buttons: list[Button]


class TextButtons(ButtonBody):
    title: NotRequired[str]


class MediaButtons(ButtonBody):
    media: ButtonsMedia


Buttons = TextButtons | MediaButtons


class CarouselUrlVideo(InteractiveUrlMedia):
    thumbnail: NotRequired[str]


class CarouselBase64Video(InteractiveBase64Media):
    thumbnail: NotRequired[str]


class CarouselCardBody(TypedDict):
    body: str
    buttons: list[Button]


class ImageCarouselCard(CarouselCardBody):
    image: InteractiveMediaSource


class VideoCarouselCard(CarouselCardBody):
    video: CarouselUrlVideo | CarouselBase64Video


CarouselCard = ImageCarouselCard | VideoCarouselCard


class Carousel(TypedDict):
    body: str
    footer: NotRequired[str]
    cards: list[CarouselCard]


class CarouselContent(TypedDict):
    carousel: Carousel


class Address(TypedDict):
    body: str
    buttonText: NotRequired[str]
    footer: NotRequired[str]
    country: NotRequired[str]


class FlowBase(TypedDict):
    body: str
    buttonText: str
    footer: NotRequired[str]
    id: str
    token: str


class NavigateFlow(FlowBase):
    action: Literal["navigate"]
    screen: str
    dataJson: NotRequired[str]


class ExchangeFlow(FlowBase):
    action: Literal["data_exchange"]


class Poll(TypedDict):
    title: str
    options: list[str]
    multiSelect: NotRequired[bool]


class Location(TypedDict):
    lat: float
    long: float
    address: NotRequired[str]


class Contact(TypedDict):
    vcard: str


class Empty(TypedDict):
    pass


class CallPermissionRequest(TypedDict):
    body: str


class Template(TypedDict):
    name: str
    language: str
    components: NotRequired[list[Json]]


class PaymentAmount(TypedDict):
    value: int
    offset: Literal[100]


class DescribedAmount(PaymentAmount):
    description: NotRequired[str]


class Discount(DescribedAmount):
    programName: NotRequired[str]


class Pix(TypedDict):
    code: str
    merchantName: str
    key: str
    keyType: Literal["CPF", "CNPJ", "EMAIL", "PHONE", "EVP"]


class PaymentLink(TypedDict):
    uri: str


class Boleto(TypedDict):
    digitableLine: str


class PayByPix(TypedDict):
    pixDynamicCode: Pix
    paymentLink: NotRequired[PaymentLink]
    boleto: NotRequired[Boleto]


class PayByLink(TypedDict):
    pixDynamicCode: NotRequired[Pix]
    paymentLink: PaymentLink
    boleto: NotRequired[Boleto]


class PayByBoleto(TypedDict):
    pixDynamicCode: NotRequired[Pix]
    paymentLink: NotRequired[PaymentLink]
    boleto: Boleto


PaymentSettings = PayByPix | PayByLink | PayByBoleto


class Expiration(TypedDict):
    timestamp: int
    description: str


class PaymentItem(TypedDict):
    retailerId: str
    name: str
    amount: PaymentAmount
    quantity: int
    saleAmount: NotRequired[PaymentAmount]


class Itemization(TypedDict):
    catalogId: NotRequired[str]
    expiration: NotRequired[Expiration]
    items: list[PaymentItem]
    subtotal: PaymentAmount
    tax: DescribedAmount
    shipping: NotRequired[DescribedAmount]
    discount: NotRequired[Discount]


class OrderDetailsBase(TypedDict):
    referenceId: str
    type: Literal["digital-goods", "physical-goods"]
    body: str
    footer: NotRequired[str]
    currency: Literal["BRL"]
    totalAmount: PaymentAmount
    paymentSettings: PaymentSettings


class ItemizedOrderDetails(OrderDetailsBase):
    order: Itemization
    headerImageUrl: NotRequired[str]


class OrderState(TypedDict):
    status: Literal[
        "pending", "processing", "partially_shipped", "shipped", "completed", "canceled"
    ]
    description: NotRequired[str]


class PaymentState(TypedDict):
    status: Literal["pending", "captured", "failed"]
    timestamp: NotRequired[int]


class OrderStatusBase(TypedDict):
    referenceId: str
    body: str
    footer: NotRequired[str]


class StatusByOrder(OrderStatusBase):
    order: OrderState
    payment: NotRequired[PaymentState]


class StatusByPayment(OrderStatusBase):
    order: NotRequired[OrderState]
    payment: PaymentState


class TextContent(TypedDict):
    text: str


class ImageContent(TypedDict):
    image: UrlImage | Base64Image | DescriptorImage


class VideoContent(TypedDict):
    video: UrlVideo | Base64Video | DescriptorMedia


class FileContent(TypedDict):
    file: UrlFile | Base64File | DescriptorFile


class VoiceContent(TypedDict):
    voice: UrlVoice | Base64Voice | DescriptorVoice


class StickerContent(TypedDict):
    sticker: UrlSticker | Base64Sticker | DescriptorSticker


class StickerPackContent(TypedDict):
    stickerPack: ImageStickerPack | UploadedStickerPack | ForwardedStickerPack


class PollContent(TypedDict):
    poll: Poll


class LocationContent(TypedDict):
    location: Location


class ContactContent(TypedDict):
    contact: Contact


class PhoneRequestContent(TypedDict):
    requestPhoneNumber: Empty


class ProductContent(TypedDict):
    product: Product


class ProductListContent(TypedDict):
    productList: ProductList


class OrderContent(TypedDict):
    order: Order


class ListContent(TypedDict):
    list: InteractiveList


class ButtonsContent(TypedDict):
    buttons: Buttons


class AddressContent(TypedDict):
    addressMessage: Address


class FlowContent(TypedDict):
    flow: NavigateFlow | ExchangeFlow


class PermissionContent(TypedDict):
    callPermissionRequest: CallPermissionRequest


class OrderDetailsContent(TypedDict):
    orderDetails: OrderDetailsBase | ItemizedOrderDetails


class OrderStatusContent(TypedDict):
    orderStatus: StatusByOrder | StatusByPayment


class TemplateContent(TypedDict):
    template: Template


Content = (
    TextContent
    | ImageContent
    | VideoContent
    | FileContent
    | VoiceContent
    | StickerContent
    | StickerPackContent
    | PollContent
    | LocationContent
    | ContactContent
    | PhoneRequestContent
    | ProductContent
    | ProductListContent
    | OrderContent
    | ListContent
    | ButtonsContent
    | CarouselContent
    | AddressContent
    | FlowContent
    | PermissionContent
    | OrderDetailsContent
    | OrderStatusContent
    | TemplateContent
)


class SendMessage(TypedDict):
    conversation: ConversationReference
    content: Content
    transport: NotRequired[Literal["auto", "linked_devices", "official_api"]]
    isForwarded: NotRequired[bool]
    mentions: NotRequired[list[str]]
    quotedMessage: NotRequired[QuotedMessage]
