@echo off
rem Membuat "Rupa Studio.exe" memakai compiler .NET Framework bawaan Windows.
cd /d "%~dp0"
"%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /target:winexe /optimize+ /win32icon:icon.ico /r:System.Management.dll "/out:..\Rupa Studio.exe" RupaStudio.cs
