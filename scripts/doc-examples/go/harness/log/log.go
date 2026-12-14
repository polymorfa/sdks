// Package log stands in for the standard log package while examples run in one
// process: a fatal log ends the example, not the process.
package log

import "fmt"

// Exit is the panic value of a fatal log.
type Exit struct{ Message string }

func Fatal(v ...any)                 { panic(Exit{fmt.Sprint(v...)}) }
func Fatalf(format string, v ...any) { panic(Exit{fmt.Sprintf(format, v...)}) }
