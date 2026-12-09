package com.example.imageclassifier;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class ImageclassifierApplication {

	public static void main(String[] args) {
		SpringApplication.run(ImageclassifierApplication.class, args);
	}

}
