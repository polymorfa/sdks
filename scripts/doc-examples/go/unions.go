package main

import (
	"go/types"
	"strings"
)

// unions lists the SDK types that stand for one of several JSON shapes. The SDK
// writes the discriminator itself, so the JSON value picks the Go type here.
var unions map[string]func(s *sdk, t types.Type, v any, at string) (*node, error)

func init() {
	unions = map[string]func(s *sdk, t types.Type, v any, at string) (*node, error){
		"UsageDimension":           scalarUnion,
		"AudienceProfileAttribute": attribute,
		"TemplateHeaderExample":    headerExample,
		"CampaignFollowUpMessage": variant("type", map[string]string{
			"text":     "CampaignFollowUpTextMessage",
			"template": "CampaignFollowUpTemplateMessage",
		}),
		"CampaignReplyFlowSend": variant("kind", map[string]string{
			"text":      "CampaignReplyText",
			"buttons":   "CampaignReplyButtons",
			"list":      "CampaignReplyList",
			"flow_form": "CampaignReplyFlowForm",
		}),
		"CampaignReplyFlowMatch": variant("kind", map[string]string{
			"choice":          "CampaignReplyChoice",
			"keyword":         "CampaignReplyKeyword",
			"flow_submission": "CampaignReplySubmission",
		}),
		"AudienceSegmentCondition": segmentCondition,
	}
}

// isPointer reports whether a union is taken by pointer, and strips it.
func isPointer(t types.Type) (types.Type, string) {
	if p, ok := types.Unalias(t).(*types.Pointer); ok {
		return p.Elem(), "&"
	}
	return t, ""
}

func variant(key string, kinds map[string]string) func(*sdk, types.Type, any, string) (*node, error) {
	return func(s *sdk, t types.Type, v any, at string) (*node, error) {
		o, ok := v.(*object)
		if !ok {
			return nil, cannot("%s must be an object", at)
		}
		kind, _ := o.get(key)
		name, ok := kinds[queryText(kind)]
		if !ok {
			return nil, cannot("%s has no SDK type for %s %v", at, key, kind)
		}
		return s.structure(s.lookup(name), o.without(map[string]bool{key: true}), at)
	}
}

func segmentCondition(s *sdk, t types.Type, v any, at string) (*node, error) {
	o, ok := v.(*object)
	if !ok {
		return nil, cannot("%s must be an object", at)
	}
	field, _ := o.get("field")
	operator, _ := o.get("operator")
	drop := map[string]bool{"field": true, "operator": true}
	var name string
	switch queryText(field) + " " + queryText(operator) {
	case "tag contains":
		name = "AudienceSegmentTagContains"
	case "tag in":
		name = "AudienceSegmentTagIn"
	case "tag exists":
		name = "AudienceSegmentTagExists"
	case "attribute equals":
		name = "AudienceSegmentAttributeEquals"
	case "attribute contains", "attribute before", "attribute after":
		name = "AudienceSegmentAttributeText"
		drop["operator"] = false
	case "attribute in":
		name = "AudienceSegmentAttributeIn"
	case "attribute greater_than", "attribute less_than":
		name = "AudienceSegmentAttributeCompare"
		drop["operator"] = false
	case "attribute exists":
		name = "AudienceSegmentAttributeExists"
	case "consent equals":
		name = "AudienceSegmentConsentEquals"
	default:
		if queryText(field) != "campaign" {
			return nil, cannot("%s has no SDK type for this condition", at)
		}
		name = "AudienceSegmentCampaignOutcome"
	}
	return s.structure(s.lookup(name), o.without(drop), at)
}

// scalarUnion is a string, number or boolean.
func scalarUnion(s *sdk, t types.Type, v any, at string) (*node, error) {
	key := map[string]string{"a string": "String", "a number": "Number", "a boolean": "Bool"}[jsonKind(v)]
	if key == "" {
		return nil, cannot("%s must be a string, number or boolean", at)
	}
	base, prefix := isPointer(t)
	f, _ := findField(base, key)
	child, err := s.value(f.v.Type(), v, at)
	if err != nil {
		return nil, err
	}
	return &node{prefix: prefix + s.typeName(base), elements: []element{{key, child}}}, nil
}

func attribute(s *sdk, t types.Type, v any, at string) (*node, error) {
	base, prefix := isPointer(t)
	n := &node{prefix: prefix + s.typeName(base), elements: []element{}}
	if v == nil {
		return n, nil
	}
	f, _ := findField(base, "value")
	child, err := scalarUnion(s, f.v.Type(), v, at)
	if err != nil {
		return nil, err
	}
	n.elements = append(n.elements, element{"Value", child})
	return n, nil
}

func headerExample(s *sdk, t types.Type, v any, at string) (*node, error) {
	base, prefix := isPointer(t)
	key := "location"
	if _, ok := v.(string); ok {
		key = "media"
	}
	f, _ := findField(base, key)
	child, err := s.value(f.v.Type(), v, strings.TrimSuffix(at, "example")+key)
	if err != nil {
		return nil, err
	}
	return &node{prefix: prefix + s.typeName(base), elements: []element{{f.v.Name(), child}}}, nil
}
