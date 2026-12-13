package polymorfa

type WhatsAppAccountType string

const (
	WhatsAppApp     WhatsAppAccountType = "whatsapp_app"
	BusinessApp     WhatsAppAccountType = "business_app"
	MetaCloud       WhatsAppAccountType = "meta_cloud"
	MetaCoexistence WhatsAppAccountType = "meta_coexistence"
)

type TestingPrimaryPlatform string

const (
	TestingAndroid TestingPrimaryPlatform = "android"
	TestingIOS     TestingPrimaryPlatform = "ios"
)

type ContactEncryption string

const (
	ContactEndToEnd    ContactEncryption = "end_to_end"
	ContactHybrid      ContactEncryption = "hybrid"
	ContactNotEndToEnd ContactEncryption = "not_end_to_end"
)

type TestingAccountModeRequest struct {
	AccountType     WhatsAppAccountType    `json:"accountType"`
	PrimaryPlatform TestingPrimaryPlatform `json:"primaryPlatform,omitempty"`
}
type TestingAccountMode struct {
	Connection      string                  `json:"connection"`
	AccountType     WhatsAppAccountType     `json:"accountType"`
	PrimaryPlatform *TestingPrimaryPlatform `json:"primaryPlatform"`
	Changed         bool                    `json:"changed"`
	UnlinkedDevices []int                   `json:"unlinkedDevices"`
}

func validateTestingMode(account WhatsAppAccountType, platform TestingPrimaryPlatform, required bool) error {
	if account == "" && !required {
		account = WhatsAppApp
	}
	if err := contractOne(string(account), "accountType", "whatsapp_app", "business_app", "meta_cloud", "meta_coexistence"); err != nil {
		return err
	}
	if platform != "" {
		if account == MetaCloud {
			return configuration("primaryPlatform", "Official API mode does not accept a phone platform.")
		}
		if err := contractOne(string(platform), "primaryPlatform", "android", "ios"); err != nil {
			return err
		}
	}
	return nil
}
